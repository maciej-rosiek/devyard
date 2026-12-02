import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { agentFor, sessionFor } from '../agents/index.ts';
import { SESSION_AGENT_FLAGS_VARIABLE } from '../agents/fixtures/session-agent.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';
import { PROMPT_TUNING_OFF } from '../domain/prompt-tuning.ts';
import { REVIEW_GUIDE_OFF } from '../domain/review-guide.ts';
import { HOST_SANDBOX, NO_ENVIRONMENT } from '../domain/sandbox.ts';
import { SCORING_OFF } from '../domain/scores.ts';
import type { Team } from '../domain/tenancy.ts';
import { directoryExecutor } from '../executors/directory.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem } from '../store/testing.ts';
import { parseWorkflow } from './loader.ts';
import { WorkflowRunner } from './runner.ts';

const sessionAgent = fileURLToPath(new URL('../agents/fixtures/session-agent.ts', import.meta.url));
const stores: Store[] = [];
const runners: WorkflowRunner[] = [];

const WORKFLOW = `
name: hosted
title: Hosted
start: building
phases:
  - { id: building, kind: agent, title: Building, lane: working, prompt: build.md, outcomes: { built: done }, otherwise: stuck }
  - id: asking
    kind: agent
    title: Asking
    lane: working
    prompt: ask.md
    counter: askRounds
    continuesSession: true
    outcomes: { questions: { to: waiting, incrementCounter: askRounds } }
    otherwise: stuck
  - { id: waiting, kind: person, title: Waiting, lane: waiting, form: questions, onMessage: asking }
  - { id: stuck, kind: person, title: Stuck, lane: waiting }
  - { id: done, kind: done, title: Done, lane: done }
`;

vi.stubEnv(TEST_PROVIDERS_VARIABLE, sessionAgent);

afterEach(async () => {
  await Promise.all(runners.splice(0).map((runner) => runner.stop()));
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

interface AgentTurn {
  prompt: string;
  resumed: boolean;
  steer: string;
}

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error('the wait timed out');
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function devyardWithHostedAgent(phase: string, agentFlags: string[]) {
  vi.stubEnv(SESSION_AGENT_FLAGS_VARIABLE, agentFlags.join(' '));
  const dir = mkdtempSync(join(tmpdir(), 'devyard-session-steps-'));
  const promptRoot = join(dir, 'prompts');
  mkdirSync(promptRoot);
  writeFileSync(join(promptRoot, 'build.md'), 'slow build {itemId}');
  writeFileSync(join(promptRoot, 'ask.md'), 'ask {itemId} round {round}');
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
      gate: [],
      executor: { kind: 'directory', root: join(dir, 'workspaces') },
      agents: [scriptedProfile('session-agent')],
      defaultAgent: { profile: 'fake', model: '', effort: '' },
      limits: { parallelItems: 1, agentTimeoutMinutes: 1, quietAfterResultMinutes: 0, removeWorktreeAfterDays: 7, stallNoticeMinutes: 0 },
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
  const item = await store.work.createItem({ ...newTestItem('DEMO-1', { workflow: 'hosted', phase, branch: 'feat/demo' }), teamId: team.id });
  const workflows = [parseWorkflow(WORKFLOW, 'hosted.yaml')];
  const newRunner = (): WorkflowRunner =>
    new WorkflowRunner({
      store,
      sessionOf: sessionFor,
      agentFor: (chosen, options) => agentFor(chosen, chosen.settings.defaultAgent, options),
      parallelItemsOf: () => 1,
      executorFor: () => directoryExecutor(join(dir, 'workspaces')),
      codeHostFor: () => {
        throw new Error('no code host in this test');
      },
      workflowsOf: () => workflows,
      runsDir: join(dir, 'runs'),
      pollMs: 50,
      now: () => new Date(),
    });
  const worktree = join(dir, 'workspaces', 'acme', 'web', 'DEMO-1');
  const agentTurns = (): AgentTurn[] =>
    existsSync(join(worktree, 'agent-turns.jsonl'))
      ? readFileSync(join(worktree, 'agent-turns.jsonl'), 'utf8')
          .split('\n')
          .filter((line) => line !== '')
          .map((line) => JSON.parse(line))
      : [];
  const agentLog = async (index = 0): Promise<string> => {
    const step = (await store.steps.steps(item.id))[index];
    return step ? readFileSync(join(step.dir, 'agent.log'), 'utf8') : '';
  };
  const turnStarted = async (): Promise<boolean> => (await agentLog()).includes('"origin":"prompt"');
  return { store, newRunner, itemId: item.id, worktree, agentTurns, agentLog, turnStarted };
}

function sessionLines(log: string): number {
  return log.split('\n').filter((line) => line.startsWith('{"type":"session"')).length;
}

describe('steps through the session of the agent worker', () => {
  it('steer now goes into the running session live, in the same step and host, without a new round', async () => {
    // given
    const { store, newRunner, itemId, agentTurns, agentLog, turnStarted } = await devyardWithHostedAgent('building', ['--contract', 'built']);
    const runner = newRunner();
    const working = runner.tick();
    await until(async () => runner.isRunningAgent(itemId) && (await turnStarted()));

    // when
    const steer = await runner.steer(itemId, 'Use the small header.', 'local', 'now');
    const problems = await working;

    // then
    const steps = await store.steps.steps(itemId);
    expect(problems).toEqual([]);
    expect(steps.map((step) => [step.phase, step.round, step.state, step.outcome, step.steeredBy])).toEqual([
      ['building', 1, 'finished', 'built', [steer.id]],
    ]);
    expect(await agentLog()).toContain('"type":"steered"');
    expect(sessionLines(await agentLog())).toBe(1);
    expect(agentTurns()[0]?.steer).toContain('Use the small header.');
    expect((await store.work.item(itemId))?.phase).toBe('done');
    expect((await store.work.messages(itemId)).find((message) => message.id === steer.id)?.steer).toEqual({ mode: 'now', state: 'delivered' });
  });

  it('a queued steer becomes a prompt on the same session after the turn, and only the last result counts', async () => {
    // given
    const { store, newRunner, itemId, worktree, agentTurns, agentLog, turnStarted } = await devyardWithHostedAgent('building', [
      '--contract',
      'built',
    ]);
    const runner = newRunner();
    const working = runner.tick();
    await until(async () => runner.isRunningAgent(itemId) && (await turnStarted()));

    // when
    const steer = await runner.steer(itemId, 'Also cover the dark theme.', 'local', 'queue');
    writeFileSync(join(worktree, 'agent-go'), '');
    await working;

    // then
    const steps = await store.steps.steps(itemId);
    expect(steps.map((step) => [step.state, step.outcome, step.steeredBy])).toEqual([['finished', 'built', [steer.id]]]);
    expect(agentTurns().map((turn) => turn.steer.includes('Also cover the dark theme.'))).toEqual([false, true]);
    expect(sessionLines(await agentLog())).toBe(1);
  });

  it('a turn that ends without a result gets one more prompt on the same session that asks for it', async () => {
    // given
    const { store, newRunner, itemId, agentTurns, agentLog } = await devyardWithHostedAgent('asking', [
      '--forgets-result',
      '--contract',
      'questions',
    ]);
    const runner = newRunner();

    // when
    const problems = await runner.tick();

    // then
    const steps = await store.steps.steps(itemId);
    expect(problems).toEqual([]);
    expect(steps.map((step) => [step.state, step.outcome])).toEqual([['finished', 'questions']]);
    expect(agentTurns().map((turn) => turn.prompt.split(' ').slice(0, 4).join(' '))).toEqual(['ask DEMO-1 round 1', 'Your turn ended without']);
    expect(sessionLines(await agentLog())).toBe(1);
  });

  it('a restart of Devyard during a step attaches to the running host and finishes the step from its log', async () => {
    // given
    const { store, newRunner, itemId, worktree, agentLog, turnStarted } = await devyardWithHostedAgent('building', ['--contract', 'built']);
    const first = newRunner();
    first.start();
    await until(async () => (await turnStarted()) && (await store.steps.steps(itemId))[0]?.process !== null);
    await first.stop();

    // when
    const second = newRunner();
    runners.push(second);
    second.start();
    writeFileSync(join(worktree, 'agent-go'), '');
    await until(async () => (await store.work.item(itemId))?.phase === 'done');

    // then
    const steps = await store.steps.steps(itemId);
    expect(steps.map((step) => [step.state, step.outcome])).toEqual([['finished', 'built']]);
    expect(sessionLines(await agentLog())).toBe(1);
    expect(await agentLog()).toContain('"type":"exit","code":0,"end":"close"');
  });

  it('the next question round of a phase continues the session of its previous step with a short prompt', async () => {
    // given
    const { store, newRunner, itemId, agentTurns } = await devyardWithHostedAgent('asking', ['--contract', 'questions']);
    const runner = newRunner();
    await runner.tick();
    await runner.say(itemId, 'Use the blue theme.', 'local');

    // when
    const problems = await runner.tick();

    // then
    const steps = await store.steps.steps(itemId);
    const [first, second] = agentTurns();
    expect(problems).toEqual([]);
    expect(steps.map((step) => [step.phase, step.round, step.state, step.outcome])).toEqual([
      ['asking', 1, 'finished', 'questions'],
      ['asking', 2, 'finished', 'questions'],
    ]);
    expect(steps[1]?.sessionId).toBe(steps[0]?.sessionId);
    expect(first).toMatchObject({ prompt: 'ask DEMO-1 round 1', resumed: false });
    expect(second?.prompt).toContain('You continue your session of this phase.');
    expect(second?.resumed).toBe(true);
    expect((await store.work.item(itemId))?.counters).toEqual({ askRounds: 2 });
  });

  it('a question round runs fresh with the full prompt when the session cannot be resumed', async () => {
    // given
    const { store, newRunner, itemId, agentTurns } = await devyardWithHostedAgent('asking', ['--contract', 'questions']);
    const runner = newRunner();
    await runner.tick();
    await runner.say(itemId, 'Use the blue theme.', 'local');
    const [asked] = await store.steps.steps(itemId);
    rmSync(join(process.env['XDG_CACHE_HOME'] ?? '', 'devyard', 'pi-sessions', asked?.sessionId ?? ''), { recursive: true });

    // when
    const problems = await runner.tick();

    // then
    const steps = await store.steps.steps(itemId);
    expect(problems).toEqual([]);
    expect(steps.map((step) => [step.round, step.state, step.outcome])).toEqual([
      [1, 'finished', 'questions'],
      [2, 'failed', 'failed'],
      [2, 'finished', 'questions'],
    ]);
    expect(agentTurns().map((turn) => [turn.prompt, turn.resumed])).toEqual([
      ['ask DEMO-1 round 1', false],
      ['ask DEMO-1 round 2', false],
    ]);
  });
});
