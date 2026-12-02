import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { agentFor } from '../agents/index.ts';
import { codeHostFor } from '../code-hosts/index.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Store } from '../ports/store.ts';
import { promptHashOf } from '../shared/prompt.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, newTestStep, TEST_TEAM } from '../store/testing.ts';
import { createPromptTuning } from './service.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';

const fakeTuner = fileURLToPath(new URL('./fixtures/fake-tuner.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fakeTuner);
const stores: Store[] = [];

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

function tuningTeam(dir: string): Team {
  const promptRoot = join(dir, 'prompts');
  mkdirSync(promptRoot, { recursive: true });
  writeFileSync(join(promptRoot, 'build.md'), 'Build {itemId}. Run the tests.\n');
  writeFileSync(join(promptRoot, 'specify.md'), 'Specify {itemId}. Ask the open questions.\n');
  writeFileSync(join(promptRoot, 'tune-prompt.md'), 'Tune the prompt `{promptFile}`.');
  return {
    ...TEST_TEAM,
    settings: {
      ...TEST_TEAM.settings,
      promptRoot,
      agents: [scriptedProfile('fake-tuner')],
      defaultAgent: { profile: 'fake', model: '', effort: '' },
      scoring: { enabled: true, scorers: [], waitForFollowUpMinutes: 1440, batchSize: 8 },
      promptTuning: {
        enabled: true,
        cron: '0 7 * * 1',
        timeZone: 'UTC',
        minRuns: 3,
        threshold: 0.7,
        prompt: 'tune-prompt.md',
        apply: 'write',
        branchPrefix: 'devyard/prompt-',
      },
    },
  };
}

async function scoredRuns(store: Store, team: Team, promptFile: string, score: number): Promise<void> {
  const item = await store.work.createItem(newTestItem(`ACME-${promptFile.length}-${score * 10}`));
  const promptHash = promptHashOf(readFileSync(join(team.settings.promptRoot, promptFile), 'utf8'));
  for (const round of [1, 2, 3]) {
    const step = await store.steps.startStep(newTestStep(item.id, { name: `0${round}-${promptFile}`, state: 'finished', promptFile, promptHash }));
    const started = await store.scores.startScore({
      stepId: step.id,
      itemId: item.id,
      teamId: team.id,
      scorerId: 'quality',
      promptFile,
      promptHash,
      phase: step.phase,
      model: '',
      state: 'running',
      score: null,
      criteria: [],
      summary: '',
      promptIssues: [],
      agent: 'fake',
      scorerModel: '',
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      durationMs: null,
      error: '',
      dir: join(team.settings.homeDir, 'none'),
      startedAt: new Date().toISOString(),
      endedAt: null,
      requestedBy: null,
      batchId: null,
    });
    await store.scores.finishScore(started.id, { state: 'finished', score, summary: `Run ${round}` });
  }
}

function tuningOf(store: Store, dir: string) {
  return createPromptTuning({
    store,
    agentFor: (tuned) => agentFor(tuned, tuned.settings.defaultAgent, { fast: false }),
    codeHostFor: (tuned) => codeHostFor(tuned.settings.codeHost),
    runsDir: join(dir, 'runs'),
    now: () => new Date(),
    onProblem: () => undefined,
  });
}

describe('prompt tuning', () => {
  it('proposes a change for a low-scoring prompt only, applies it, and supersedes a stale one', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-tuning-'));
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    const team = tuningTeam(dir);
    await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
    await store.tenancy.upsertTeam(team);
    await scoredRuns(store, team, 'build.md', 0.4);
    await scoredRuns(store, team, 'specify.md', 0.9);
    const tuning = tuningOf(store, dir);

    // when
    const build = await tuning.tune(team, 'build.md', false);
    const specify = await tuning.tune(team, 'specify.md', false);
    const forced = await tuning.tune(team, 'specify.md', true);
    const applied = 'proposal' in build ? await tuning.apply(team, build.proposal.id) : undefined;
    writeFileSync(join(team.settings.promptRoot, 'specify.md'), 'Specify {itemId}. Ask only what the code does not answer.\n');
    const stale = 'proposal' in forced ? await tuning.apply(team, forced.proposal.id) : undefined;

    // then
    expect('proposal' in build && build.proposal.evidence).toHaveLength(3);
    expect('skipped' in specify).toBe(true);
    expect(applied?.state).toBe('applied');
    expect(readFileSync(join(team.settings.promptRoot, 'build.md'), 'utf8')).toBe(
      'Build {itemId}. Run the tests.\nRun the verify command of each repository before you report.\n',
    );
    expect(stale?.state).toBe('superseded');
  }, 30_000);

  it('shows the tuner the earlier proposals with the scores before and after them', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-tuning-'));
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    const team = tuningTeam(dir);
    await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
    await store.tenancy.upsertTeam(team);
    await scoredRuns(store, team, 'build.md', 0.4);
    const tuning = tuningOf(store, dir);
    const first = await tuning.tune(team, 'build.md', false);
    if ('proposal' in first) await tuning.apply(team, first.proposal.id);
    await scoredRuns(store, team, 'build.md', 0.6);

    // when
    await tuning.tune(team, 'build.md', true);

    // then
    const tuningDir = join(dir, 'runs', '_tuning', team.id);
    const latest = readdirSync(tuningDir).toSorted().at(-1) ?? '';
    const history = readFileSync(join(tuningDir, latest, 'history.md'), 'utf8');
    expect(history).toContain('applied');
    expect(history).toContain('Before: 3 runs, average 0.40, 3 low. After: 3 runs, average 0.60, 0 low.');
    expect(history).toContain('Words: 5 before, 15 after.');
  }, 30_000);
});
