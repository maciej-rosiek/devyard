import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { agentFor } from '../agents/index.ts';
import type { Team } from '../domain/tenancy.ts';
import { ALL_CHANGES } from '../domain/review-scopes.ts';
import type { Item } from '../domain/work.ts';
import { patchesOf } from '../executors/index.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, TEST_TEAM } from '../store/testing.ts';
import { createReviewGuideService } from './service.ts';
import type { ReviewGuideService } from './service.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';

const fakeAgent = fileURLToPath(new URL('./fixtures/fake-guide-agent.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fakeAgent);
const stores: Store[] = [];
const services: ReviewGuideService[] = [];

afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.stop()));
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

const PATCHES_FRESH_MS = 10_000;

function git(dir: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=Devyard', '-c', 'user.email=devyard@example.invalid', ...args], { cwd: dir, encoding: 'utf8' }).trim();
}

const SERVICE = [
  'export function price(euros) {',
  '  return euros;',
  '}',
  '',
  ...Array.from({ length: 12 }, (_, line) => `// line ${line}`),
  '',
  'export function total(prices) {',
  '  return prices.reduce((sum, value) => sum + value, 0);',
  '}',
  '',
];

function featureRepository(root: string): string {
  const dir = join(root, 'worktree');
  mkdirSync(join(dir, 'src'), { recursive: true });
  git(dir, 'init', '--quiet', '--initial-branch', 'main');
  writeFileSync(join(dir, 'src', 'service.ts'), SERVICE.join('\n'));
  writeFileSync(join(dir, 'README.md'), 'Prices of the shop.\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '--quiet', '-m', 'Start');
  git(dir, 'update-ref', 'refs/remotes/origin/HEAD', 'HEAD');
  const changed = SERVICE.map((line) =>
    line === '  return euros;'
      ? '  return euros * 100;'
      : line.includes('sum + value')
        ? '  return Math.round(prices.reduce((sum, value) => sum + value, 0));'
        : line,
  );
  writeFileSync(join(dir, 'src', 'service.ts'), changed.join('\n'));
  writeFileSync(join(dir, 'src', 'service.test.ts'), 'expect(price(1)).toBe(100);\n');
  writeFileSync(join(dir, 'README.md'), 'Prices  of the shop.\n');
  return dir;
}

function guideTeam(root: string): Team {
  mkdirSync(join(root, 'prompts'), { recursive: true });
  writeFileSync(join(root, 'prompts', 'review-guide.md'), 'Guide {itemKey}: read {changesFile}, write {guideFile}.');
  return {
    ...TEST_TEAM,
    settings: {
      ...TEST_TEAM.settings,
      promptRoot: join(root, 'prompts'),
      agents: [scriptedProfile('fake-guide')],
      defaultAgent: { profile: 'fake', model: '', effort: '' },
      reviewGuide: { enabled: true, prompt: 'review-guide.md', profile: '', model: '', effort: '' },
    },
  };
}

interface GuideSetup {
  service: ReviewGuideService;
  team: Team;
  item: Item;
  worktree: string;
  later: () => void;
}

async function guideSetup(): Promise<GuideSetup> {
  let clock = Date.parse('2026-11-13T10:00:00.000Z');
  const root = mkdtempSync(join(tmpdir(), 'devyard-guide-'));
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  const team = guideTeam(root);
  await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
  await store.tenancy.upsertTeam(team);
  const worktree = featureRepository(root);
  const item = await store.work.createItem(newTestItem('ACME-7', { worktreeDir: worktree, repositories: [] }));
  const service = createReviewGuideService({
    guidesDir: join(root, 'guides'),
    patchesOf: async (_team, guided) => patchesOf(guided.worktreeDir, guided.repositories),
    agentFor: (chosenTeam) => agentFor(chosenTeam, chosenTeam.settings.defaultAgent, { fast: false }),
    announce: async () => undefined,
    now: () => new Date(clock),
    onProblem: (where, error) => {
      throw new Error(`${where}: ${String(error)}`);
    },
  });
  services.push(service);
  service.activate();
  return {
    service,
    team,
    item,
    worktree,
    later: () => {
      clock += PATCHES_FRESH_MS + 1;
    },
  };
}

async function finishedGuide(service: ReviewGuideService, team: Team, item: Item): Promise<void> {
  await service.request(team, item, ALL_CHANGES);
  await vi.waitFor(async () => expect((await service.view(team, item, ALL_CHANGES)).state).toBe('finished'), { timeout: 15_000, interval: 100 });
}

describe('the review guide', () => {
  it('splits the changes of an item into described blocks in the order of the layers of the agent', async () => {
    // given
    const { service, team, item } = await guideSetup();

    // when
    const requested = await service.request(team, item, ALL_CHANGES);
    await vi.waitFor(async () => expect((await service.view(team, item, ALL_CHANGES)).state).toBe('finished'), { timeout: 15_000, interval: 100 });
    const guide = await service.view(team, item, ALL_CHANGES);

    // then
    expect(requested.state).toBe('running');
    expect(guide.layers.map((layer) => [layer.title, layer.blocks.map((block) => block.title)])).toEqual([
      ['Prices', ['Price in cents', 'Rounding']],
    ]);
    expect(guide.layers[0]?.blocks[0]?.hunks[0]).toContain('+  return euros * 100;');
    expect(guide.tests.map((block) => block.path)).toEqual(['src/service.test.ts']);
    expect(guide.minor.map((block) => [block.path, block.title])).toEqual([['README.md', '']]);
    expect(guide.outdated).toEqual([]);
  });

  it('keeps the blocks of the hunks that did not change and says the guide is out of date after a change of the code', async () => {
    // given
    const { service, team, item, worktree, later } = await guideSetup();
    await finishedGuide(service, team, item);
    const serviceFile = join(worktree, 'src', 'service.ts');

    // when
    writeFileSync(serviceFile, readFileSync(serviceFile, 'utf8').replace('Math.round(', 'Math.floor('));
    later();
    const guide = await service.view(team, item, ALL_CHANGES);

    // then
    expect(guide.outdated).toEqual(['1 file changed since the guide: service.ts.']);
    expect(guide.layers[0]?.blocks.map((block) => block.title)).toEqual(['Price in cents']);
    expect(guide.unguided.map((block) => block.path)).toEqual(['src/service.ts']);
  });
});
