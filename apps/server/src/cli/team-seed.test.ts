import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { LOCAL_USER } from '../api/index.ts';
import { openStore } from '../store/index.ts';
import { seedTeams } from './seed.ts';
import { readTeamSeeds } from './team-seed.ts';

const exampleDir = resolve(import.meta.dirname, '..', '..', '..', '..', 'example');
const exampleConfig = join(exampleDir, 'devyard.yaml');
const exampleTeamDir = join(exampleDir, 'teams', 'web');

describe('team seed', () => {
  it('the seed of the example makes the local user owner of its organization, with its sources and repositories', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    const seeds = readTeamSeeds(exampleConfig);

    // when
    await seedTeams(store, seeds, LOCAL_USER);

    // then
    const team = await store.tenancy.teamBySlug('acme', 'web');
    expect(team?.name).toBe('Acme Web');
    expect(team?.settings.homeDir).toBe(exampleDir);
    expect(team?.settings.workflowDir).toBe(join(exampleTeamDir, 'workflows'));
    expect(team?.settings.executor).toEqual({ kind: 'git-worktree', root: join(exampleDir, '.devyard', 'worktrees') });
    expect(team?.settings.repositories.map((repository) => repository.name)).toEqual(['acme-web', 'acme-api']);
    expect(team && (await store.tenancy.roleIn(LOCAL_USER.id, team))).toBe('owner');
    expect((await store.intake.sources(team?.id ?? '')).map((source) => source.kind).sort()).toEqual(['github', 'linear', 'manual']);
    await store.close();
  });

  it('a second seed keeps the time of the last poll of a watch', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    const seeds = readTeamSeeds(exampleConfig);
    await seedTeams(store, seeds, LOCAL_USER);
    const teamId = (await store.tenancy.teamBySlug('acme', 'web'))?.id ?? '';
    const [watch] = await store.intake.watches(teamId);
    await store.intake.markPolled(watch?.id ?? '', '2026-11-12T08:00:00.000Z');

    // when
    await seedTeams(store, seeds, LOCAL_USER);

    // then
    expect((await store.intake.watches(teamId)).find((seeded) => seeded.id === watch?.id)?.lastPolledAt).toBe('2026-11-12T08:00:00.000Z');
    await store.close();
  });

  it('stops the seed with a clear message when an agent profile names a provider that does not exist', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-seed-'));
    mkdirSync(join(dir, 'team'));
    writeFileSync(join(dir, 'devyard.yaml'), 'organizations:\n  - { slug: acme, name: Acme, teams: [{ slug: web, name: Acme Web, dir: team }] }\n');
    writeFileSync(
      join(dir, 'team', 'team.yaml'),
      [
        'settings:',
        '  homeDir: ..',
        '  branchTemplate: feat/{slug}',
        '  executor: { kind: directory, root: .. }',
        '  limits: { parallelItems: 1, agentTimeoutMinutes: 10 }',
        "  defaultAgent: { profile: copilot, model: '', effort: '' }",
        '  agents:',
        '    - { name: copilot, provider: github-copilt, default: { model: gpt-5 } }',
      ].join('\n'),
    );
    const store = await openStore('sqlite::memory:');

    // when
    const seeding = seedTeams(store, readTeamSeeds(join(dir, 'devyard.yaml')), LOCAL_USER);

    // then
    await expect(seeding).rejects.toThrow(
      "the agent profile copilot of the team acme/web names the provider 'github-copilt', which Devyard does not know",
    );
    await store.close();
  });
});
