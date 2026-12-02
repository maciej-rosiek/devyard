import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { agentFor } from '../agents/index.ts';
import { runsOf } from '../api/runs-of-team.ts';
import { ALL_RUNS } from '../api/runs.ts';
import type { Step } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, newTestStep, TEST_TEAM } from '../store/testing.ts';
import { loadWorkflows } from '../workflow/loader.ts';
import { promptFileOfPhase } from './prompt-file.ts';
import { createScoringService } from './service.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';

const fakeScorer = fileURLToPath(new URL('./fixtures/fake-scorer.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fakeScorer);
const workflows = loadWorkflows(fileURLToPath(new URL('../../../../example/teams/web/workflows', import.meta.url)));
const stores: Store[] = [];

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

function scoringTeam(dir: string): Team {
  mkdirSync(join(dir, 'prompts'), { recursive: true });
  writeFileSync(join(dir, 'prompts', 'score.md'), 'Score the {phase} step of {promptFile}.');
  return {
    ...TEST_TEAM,
    settings: {
      ...TEST_TEAM.settings,
      promptRoot: join(dir, 'prompts'),
      agents: [scriptedProfile('fake-scorer')],
      defaultAgent: { profile: 'fake', model: '', effort: '' },
      scoring: {
        enabled: true,
        scorers: [{ id: 'quality', prompt: 'score.md', phases: ['building'], sample: 1, profile: '', model: '', effort: '' }],
        waitForFollowUpMinutes: 1440,
        batchSize: 8,
      },
    },
  };
}

describe('run scoring', () => {
  it('scores a finished build step once its gate ended, and lists the score with the run', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-scoring-'));
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    const team = scoringTeam(dir);
    await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
    await store.tenancy.upsertTeam(team);
    const item = await store.work.createItem(newTestItem('ACME-7', { workflow: 'delivery', phase: 'building' }));
    const stepDir = join(dir, 'steps', '01-building');
    mkdirSync(stepDir, { recursive: true });
    writeFileSync(join(stepDir, 'prompt.md'), 'Build ACME-7. Run the tests.');
    const build = await store.steps.startStep(
      newTestStep(item.id, {
        name: '01-building',
        phase: 'building',
        state: 'finished',
        outcome: 'built',
        promptFile: 'build.md',
        promptHash: 'abc123',
        dir: stepDir,
        startedAt: '2026-11-12T10:00:00.000Z',
        endedAt: '2026-11-12T10:20:00.000Z',
      }),
    );
    await store.steps.startStep(
      newTestStep(item.id, {
        name: '02-gate',
        phase: 'gate',
        kind: 'command',
        state: 'failed',
        outcome: 'failed',
        gate: [{ name: 'acme-web', passed: false, log: 'one test failed' }],
        startedAt: '2026-11-12T10:21:00.000Z',
        endedAt: '2026-11-12T10:22:00.000Z',
      }),
    );
    const scoring = createScoringService({
      store,
      agentFor: (scoredTeam) => agentFor(scoredTeam, scoredTeam.settings.defaultAgent, { fast: false }),
      freeSlots: () => 1,
      promptFileOf: async (_team, step) =>
        promptFileOfPhase(
          workflows.find((workflow) => workflow.name === 'delivery'),
          step.phase,
        ),
      now: () => new Date('2026-11-12T11:00:00.000Z'),
      onProblem: (where, error) => {
        throw new Error(`${where}: ${String(error)}`);
      },
    });

    // when
    await scoring.pass();
    await vi.waitFor(async () => expect((await store.scores.scoresOfTeam(team.id))[0]?.state).toBe('finished'), { timeout: 15_000 });
    await scoring.pass();
    const runs = await runsOf(
      { store, workflows: { workflowsOf: async () => workflows } },
      team,
      { id: 'local', email: '', name: 'Local' },
      ALL_RUNS,
    );

    // then
    const scores = await store.scores.scoresOfTeam(team.id);
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({ stepId: build.id, scorerId: 'quality', promptFile: 'build.md', promptHash: 'abc123', score: 0.4 });
    expect(scores[0]?.promptIssues[0]?.quote).toBe('Run the tests');
    expect(runs.runs.find((run) => run.stepId === build.id && run.kind === 'agent')?.score).toBe(0.4);
    expect(runs.runs.some((run) => run.kind === 'score' && run.scorerId === 'quality')).toBe(true);
  }, 30_000);

  it('scores a step on request at once, without its follow-up or the sample, and again on a second request', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-scoring-'));
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    const sampled = scoringTeam(dir);
    const team: Team = {
      ...sampled,
      settings: {
        ...sampled.settings,
        scoring: {
          ...sampled.settings.scoring,
          enabled: false,
          scorers: sampled.settings.scoring.scorers.map((scorer) => ({ ...scorer, sample: 0 })),
        },
      },
    };
    await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
    await store.tenancy.upsertTeam(team);
    const item = await store.work.createItem(newTestItem('ACME-8', { workflow: 'delivery', phase: 'building' }));
    const stepDir = join(dir, 'steps', '01-building');
    mkdirSync(stepDir, { recursive: true });
    writeFileSync(join(stepDir, 'prompt.md'), 'Build ACME-8. Run the tests.');
    const build = await store.steps.startStep(
      newTestStep(item.id, {
        name: '01-building',
        phase: 'building',
        state: 'finished',
        outcome: 'built',
        promptFile: 'build.md',
        promptHash: 'abc123',
        dir: stepDir,
        startedAt: '2026-11-12T10:00:00.000Z',
        endedAt: '2026-11-12T10:20:00.000Z',
      }),
    );
    const scoring = createScoringService({
      store,
      agentFor: (scoredTeam) => agentFor(scoredTeam, scoredTeam.settings.defaultAgent, { fast: false }),
      freeSlots: () => 1,
      promptFileOf: async (_team, step) =>
        promptFileOfPhase(
          workflows.find((workflow) => workflow.name === 'delivery'),
          step.phase,
        ),
      now: () => new Date('2026-11-12T10:21:00.000Z'),
      onProblem: (where, error) => {
        throw new Error(`${where}: ${String(error)}`);
      },
    });
    scoring.activate();
    const finished = async () => (await store.scores.scoresOfItem(item.id)).filter((score) => score.state === 'finished');

    // when
    const first = await scoring.requestSteps({ team, stepIds: [build.id], userId: 'local' });
    await vi.waitFor(async () => expect(await finished()).toHaveLength(1), { timeout: 15_000 });
    const second = await scoring.requestSteps({ team, stepIds: [build.id], userId: 'local' });
    await vi.waitFor(async () => expect(await finished()).toHaveLength(2), { timeout: 15_000 });

    // then
    const scores = await store.scores.scoresOfItem(item.id);
    expect([first, second]).toEqual([
      { queued: 1, alreadyScoring: 0 },
      { queued: 1, alreadyScoring: 0 },
    ]);
    expect(scores.map((score) => [score.score, score.requestedBy])).toEqual([
      [0.9, 'local'],
      [0.9, 'local'],
    ]);
    expect(new Set(scores.map((score) => score.dir)).size).toBe(2);
  }, 30_000);

  it('scores on request a step that ran before Devyard recorded its prompt file', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-scoring-'));
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    const team = scoringTeam(dir);
    await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
    await store.tenancy.upsertTeam(team);
    const item = await store.work.createItem(newTestItem('ACME-9', { workflow: 'delivery', phase: 'building' }));
    const stepDir = join(dir, 'steps', '01-building');
    mkdirSync(stepDir, { recursive: true });
    writeFileSync(join(stepDir, 'prompt.md'), 'Build ACME-9. Run the tests.');
    const build = await store.steps.startStep(
      newTestStep(item.id, {
        name: '01-building',
        phase: 'building',
        state: 'finished',
        outcome: 'built',
        promptFile: '',
        promptHash: '',
        dir: stepDir,
        startedAt: '2026-11-12T10:00:00.000Z',
        endedAt: '2026-11-12T10:20:00.000Z',
      }),
    );
    const scoring = createScoringService({
      store,
      agentFor: (scoredTeam) => agentFor(scoredTeam, scoredTeam.settings.defaultAgent, { fast: false }),
      freeSlots: () => 1,
      promptFileOf: async (_team, step) =>
        promptFileOfPhase(
          workflows.find((workflow) => workflow.name === 'delivery'),
          step.phase,
        ),
      now: () => new Date('2026-11-12T10:21:00.000Z'),
      onProblem: (where, error) => {
        throw new Error(`${where}: ${String(error)}`);
      },
    });
    scoring.activate();
    const runsBefore = await runsOf(
      { store, workflows: { workflowsOf: async () => workflows } },
      team,
      { id: 'local', email: '', name: 'Local' },
      ALL_RUNS,
    );

    // when
    const requested = await scoring.requestSteps({ team, stepIds: [build.id], userId: 'local' });
    await vi.waitFor(async () => expect((await store.scores.scoresOfItem(item.id))[0]?.state).toBe('finished'), { timeout: 15_000 });

    // then
    expect(runsBefore.runs.find((run) => run.stepId === build.id)?.scorable).toBe(true);
    expect(requested.queued).toBe(1);
    expect((await store.scores.scoresOfItem(item.id))[0]).toMatchObject({ promptFile: 'build.md', promptHash: '', score: 0.9 });
  }, 30_000);
  it('scores the selected runs in one scorer run, and fails only the run whose score file is broken', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-scoring-'));
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    const team = scoringTeam(dir);
    await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
    await store.tenancy.upsertTeam(team);
    const prompts = ['Build ACME-11.', 'Build ACME-12.', 'Build ACME-13. BROKEN'];
    const builds: Step[] = [];
    for (const [index, prompt] of prompts.entries()) {
      const item = await store.work.createItem(newTestItem(`ACME-${11 + index}`, { workflow: 'delivery', phase: 'building' }));
      const stepDir = join(dir, 'runs', 'acme', 'web', item.key, 'steps', '01-building');
      mkdirSync(stepDir, { recursive: true });
      writeFileSync(join(stepDir, 'prompt.md'), prompt);
      builds.push(
        await store.steps.startStep(
          newTestStep(item.id, {
            name: '01-building',
            phase: 'building',
            state: 'finished',
            outcome: 'built',
            promptFile: 'build.md',
            promptHash: 'abc123',
            dir: stepDir,
            startedAt: `2026-11-12T10:0${index}:00.000Z`,
            endedAt: `2026-11-12T10:2${index}:00.000Z`,
          }),
        ),
      );
    }
    const scoring = createScoringService({
      store,
      agentFor: (scoredTeam) => agentFor(scoredTeam, scoredTeam.settings.defaultAgent, { fast: false }),
      freeSlots: () => 1,
      promptFileOf: async () => 'build.md',
      now: () => new Date('2026-11-12T10:30:00.000Z'),
      onProblem: () => undefined,
    });
    scoring.activate();
    const settled = async () => (await store.scores.scoresOfTeam(team.id)).filter((score) => score.state === 'finished' || score.state === 'failed');

    // when
    const requested = await scoring.requestSteps({ team, stepIds: builds.map((build) => build.id), userId: 'local' });
    await vi.waitFor(async () => expect(await settled()).toHaveLength(3), { timeout: 15_000 });
    const runs = await runsOf(
      { store, workflows: { workflowsOf: async () => workflows } },
      team,
      { id: 'local', email: '', name: 'Local' },
      { ...ALL_RUNS, kind: 'score' },
    );

    // then
    const scores = await store.scores.scoresOfTeam(team.id);
    expect(requested).toEqual({ queued: 3, alreadyScoring: 0 });
    expect(new Set(scores.map((score) => score.batchId)).size).toBe(1);
    expect(builds.map((build) => scores.find((score) => score.stepId === build.id)).map((score) => [score?.state, score?.score])).toEqual([
      ['finished', 0.9],
      ['finished', 0.9],
      ['failed', null],
    ]);
    expect(runs.runs.map((run) => [run.title, run.batchRuns])).toEqual([['Scored 3 runs', 3]]);
  }, 30_000);
});
