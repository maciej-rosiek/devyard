import { HOST_SANDBOX, NO_ENVIRONMENT } from '../domain/sandbox.ts';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { agentFor, sessionFor } from '../agents/index.ts';
import { REVIEW_GUIDE_OFF } from '../domain/review-guide.ts';
import { PROMPT_TUNING_OFF } from '../domain/prompt-tuning.ts';
import { SCORING_OFF } from '../domain/scores.ts';
import type { Team } from '../domain/tenancy.ts';
import { directoryExecutor } from '../executors/directory.ts';
import type { OpenedSandbox } from '../ports/sandbox.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem } from '../store/testing.ts';
import { loadWorkflows } from './loader.ts';
import { PLAIN_SANDBOX } from './plain-sandbox.ts';
import { WorkflowRunner } from './runner.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { STEER_CONTROL_VARIABLE } from './fixtures/steer-agent.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';

const steerAgent = fileURLToPath(new URL('./fixtures/steer-agent.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, steerAgent);
const workflows = loadWorkflows(fileURLToPath(new URL('../../../../example/teams/web/workflows', import.meta.url)));
const stores: Store[] = [];
const ONE_PROMPT_SANDBOX: OpenedSandbox = { ...PLAIN_SANDBOX, sandbox: { ...PLAIN_SANDBOX.sandbox, kind: 'container' } };

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

interface AgentRun {
  prompt: string;
  argv: string[];
  steer: string;
}

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error('the wait timed out');
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function itemInBuilding(gate: string, opened: OpenedSandbox = PLAIN_SANDBOX) {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-steer-'));
  const control = join(dir, 'control');
  const promptRoot = join(dir, 'prompts');
  mkdirSync(control);
  vi.stubEnv(STEER_CONTROL_VARIABLE, control);
  mkdirSync(promptRoot);
  for (const name of ['build', 'review']) {
    writeFileSync(join(promptRoot, `${name}.md`), `${name} {itemId} round {round}`);
  }
  const team: Team = {
    id: 'team-acme-web',
    organizationId: 'org-acme',
    slug: 'web',
    name: 'Acme Web',
    settings: {
      workflowDir: '',
      promptRoot,
      homeDir: dir,
      itemDocsDir: 'docs/items',
      itemDocsFolder: '{itemKey}',
      itemRecordLine: '',
      codeHost: 'github',
      branchTemplate: 'feat/{slug}',
      repositories: [],
      gate: [{ name: 'workspace', dir: '.', command: gate.replaceAll('CONTROL', control) }],
      executor: { kind: 'directory', root: join(dir, 'workspaces') },
      agents: [scriptedProfile('steer-agent', 'steerable')],
      defaultAgent: { profile: 'steerable', model: '', effort: '' },
      limits: {
        parallelItems: 1,
        agentTimeoutMinutes: 1,
        quietAfterResultMinutes: 0,
        removeWorktreeAfterDays: 7,
        stallNoticeMinutes: 0,
      },
      links: [],
      notifiers: [],
      sandbox: HOST_SANDBOX,
      environment: NO_ENVIRONMENT,
      scoring: SCORING_OFF,
      promptTuning: PROMPT_TUNING_OFF,
      reviewGuide: REVIEW_GUIDE_OFF,
    },
  };
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
  await store.tenancy.upsertTeam(team);
  const item = await store.work.createItem({
    ...newTestItem('DEMO-1', { workflow: 'delivery', phase: 'building', branch: 'feat/demo' }),
    teamId: team.id,
  });
  const runner = new WorkflowRunner({
    store,
    sessionOf: sessionFor,
    sandboxFor: async () => opened,
    agentFor: (chosen, options) => agentFor(chosen, chosen.settings.defaultAgent, options),
    parallelItemsOf: () => 1,
    executorFor: () => directoryExecutor(join(dir, 'workspaces')),
    codeHostFor: () => {
      throw new Error('no code host in this test');
    },
    workflowsOf: () => workflows,
    runsDir: join(dir, 'runs'),
    pollMs: 1_000,
    now: () => new Date(),
  });
  const agentRuns = (): AgentRun[] =>
    existsSync(join(control, 'runs.jsonl'))
      ? readFileSync(join(control, 'runs.jsonl'), 'utf8')
          .split('\n')
          .filter((line) => line !== '')
          .map((line) => JSON.parse(line))
      : [];
  const go = (name: string): void => writeFileSync(join(control, name), '');
  return { store, runner, itemId: item.id, control, agentRuns, go };
}

describe('steering an agent', () => {
  it('steer now in a sandbox other than host stops the agent and runs the phase again with the steer, resuming its session, without a new round', async () => {
    // given
    const { store, runner, itemId, agentRuns } = await itemInBuilding('test -f built.txt', ONE_PROMPT_SANDBOX);
    const working = runner.tick();
    await until(() => runner.isRunningAgent(itemId) && agentRuns().length === 1);

    // when
    const steer = await runner.steer(itemId, 'Use the small header, not the large one.', 'local', 'now');
    const problems = await working;

    // then
    const steps = await store.steps.steps(itemId);
    const [stopped, resumed] = agentRuns();
    expect(problems).toEqual([]);
    expect(steps.map((step) => [step.phase, step.round, step.state, step.outcome, step.steeredBy])).toEqual([
      ['building', 1, 'cancelled', 'steered', []],
      ['building', 1, 'finished', 'built', [steer.id]],
      ['gate', 1, 'finished', 'passed', []],
      ['reviewing', 1, 'finished', 'reviewed', []],
    ]);
    expect(stopped?.steer).toBe('');
    expect(resumed?.argv).toContain('--session');
    expect(resumed?.argv).toContain(steps[0]?.sessionId);
    expect(resumed?.steer).toContain('Use the small header, not the large one.');
    expect((await store.work.item(itemId))?.counters).toEqual({ buildRounds: 1 });
    expect((await store.work.messages(itemId)).find((message) => message.id === steer.id)?.steer).toEqual({ mode: 'now', state: 'delivered' });
  });

  it('a queued steer in a sandbox other than host runs the phase once more after the run, and only the last result counts', async () => {
    // given
    const { store, runner, itemId, control, agentRuns, go } = await itemInBuilding('test -f built.txt', ONE_PROMPT_SANDBOX);
    writeFileSync(join(control, 'unsteered-outcome'), 'needs-session');
    const working = runner.tick();
    await until(() => runner.isRunningAgent(itemId) && agentRuns().length === 1);

    // when
    const steer = await runner.steer(itemId, 'Also cover the dark theme.', 'local', 'queue');
    go('agent-go');
    await working;

    // then
    const steps = await store.steps.steps(itemId);
    expect(steps.slice(0, 2).map((step) => [step.round, step.outcome, step.steeredBy])).toEqual([
      [1, 'needs-session', []],
      [1, 'built', [steer.id]],
    ]);
    expect(agentRuns()[1]?.steer).toContain('Also cover the dark theme.');
    expect((await store.work.item(itemId))?.phase).toBe('code-review');
  });

  it('a steer sent while the gate runs goes to the next agent run after the gate failed', async () => {
    // given
    const gate = 'while [ ! -f CONTROL/gate-go ]; do sleep 0.05; done; test -f steered.txt';
    const { store, runner, itemId, agentRuns, go } = await itemInBuilding(gate);
    go('agent-go');
    const working = runner.tick();
    await until(async () => (await store.steps.steps(itemId)).some((step) => step.kind === 'command' && step.state === 'running'));

    // when
    const steer = await runner.steer(itemId, 'Write the steer down.', 'local', 'now');
    go('gate-go');
    await working;

    // then
    const steps = await store.steps.steps(itemId);
    expect(steps.map((step) => [step.phase, step.outcome, step.steeredBy])).toEqual([
      ['building', 'built', []],
      ['gate', 'failed', []],
      ['building', 'built', [steer.id]],
      ['gate', 'passed', []],
      ['reviewing', 'reviewed', []],
    ]);
    expect(agentRuns()[1]?.steer).toContain('Write the steer down.');
  });
});
