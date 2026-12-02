import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NO_TAKE_OVER } from '../domain/work.ts';
import type { OpenPullRequest } from '../domain/work.ts';
import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import { RUN_FAILED_STEP_AGAIN } from '../domain/workflow.ts';
import type { EnvironmentRequest, Executor } from '../ports/runtime.ts';
import { agentProcessOf, checkGroup } from '../shared/process-group.ts';
import { promptHashOf } from '../shared/prompt.ts';
import { newTestStep } from '../store/testing.ts';
import { branchName } from './item-names.ts';
import { codeHostWith, devyardWithOneReadyItem, directoryExecutor, stores } from './fixtures/runner-setup.ts';

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

describe('workflow runner', () => {
  it('takes an item from ready through the questions, the spec review, the build, the gate and the review to the code review', async () => {
    // given
    const { store, runner, itemId, dir } = await devyardWithOneReadyItem();

    // when
    const problems = [...(await runner.tick())];
    const asked = await store.work.item(itemId);
    await runner.act(itemId, 'answer', { answers: [{ questionId: 'Q1', option: 'a', note: 'Use the short name.' }] }, 'local');
    problems.push(...(await runner.tick()));
    const specified = await store.work.item(itemId);
    await runner.act(itemId, 'approve', {}, 'local');
    problems.push(...(await runner.tick()));
    await runner.act(itemId, 'publish', {}, 'local');
    problems.push(...(await runner.tick()));

    // then
    expect(problems).toEqual([]);
    expect(asked).toMatchObject({
      phase: 'needs-input',
      counters: { inlineRounds: 1 },
      branch: 'feat/show-the-site-in-the-report-header',
    });
    expect(specified).toMatchObject({
      phase: 'spec-review',
      title: 'Show the site of the sign-in in the report header',
      repositories: ['acme-web'],
    });
    expect(await store.work.item(itemId)).toMatchObject({
      phase: 'code-review',
      counters: { inlineRounds: 1, buildRounds: 1 },
      pendingAction: null,
      pendingSourceUpdate: null,
      proposedSplit: null,
      splitInto: null,
      splitFrom: null,
    });
    const steps = await store.steps.steps(itemId);
    expect(steps.map((step) => [step.name, step.round, step.outcome])).toEqual([
      ['01-specifying', 1, 'needs-input'],
      ['02-specifying', 2, 'spec-ready'],
      ['03-building', 1, 'built'],
      ['04-gate', 1, 'passed'],
      ['05-reviewing', 1, 'reviewed'],
      ['06-publish', 1, 'published'],
    ]);
    expect(steps[0]?.questions.map((question) => question.id)).toEqual(['Q1']);
    expect(steps[2]).toMatchObject({ promptFile: 'build.md', promptHash: promptHashOf('build {itemId} round {round}') });
    expect(steps[4]?.reviewPoints).toEqual(['[should] The test does not cover a site without a name.']);
    expect(existsSync(join(dir, 'runs', 'acme', 'web', 'DEMO-1', 'steps', '03-building', 'evidence', '01-header.png'))).toBe(true);
    expect(readdirSync(join(dir, 'runs', 'acme', 'web', 'DEMO-1', 'steps', '03-building')).filter((name) => name.includes('prompt'))).toEqual([
      'prompt.md',
    ]);
    const messages = await store.work.messages(itemId);
    expect(messages.map((message) => [message.author, message.body])).toEqual([
      ['devyard', '**Q1. Which site?**'],
      ['person', '**Q1. Which site**: (a) The site of the sign-in.\nNote: Use the short name.'],
      ['devyard', 'The spec is ready.'],
      ['devyard', 'The change is built.'],
      ['devyard', 'acme-web: https://github.com/example/acme-web/pull/1 with png'],
    ]);
    const usage = await store.steps.usageOfItem(itemId);
    expect(usage.map((row) => [row.model, row.costSource])).toEqual(Array.from({ length: 5 }, () => ['fake-agent-model', 'reported']));
  });

  it('hands an item over to a local session after three failed attempts with a pause after each', async () => {
    // given
    let attempts = 0;
    const failingExecutor: Executor = {
      kind: 'directory',
      repositoryRoot: null,
      ensure: async () => {
        attempts += 1;
        throw new Error('git fetch failed');
      },
      release: async () => ({ removed: true }),
      fingerprint: async () => '',
    };
    const { store, runner, itemId } = await devyardWithOneReadyItem({
      executorFor: () => failingExecutor,
      pollMs: 10,
      firstRetryMs: 20,
      onProblem: () => undefined,
    });

    // when
    runner.start();
    await vi.waitFor(async () => expect((await store.work.item(itemId))?.phase).toBe('needs-session'), { timeout: 5_000 });
    await runner.stop();

    // then
    expect(attempts).toBe(3);
    expect((await store.work.item(itemId))?.note).toBe('The specifying phase failed 3 times in a row: git fetch failed');
    expect((await store.work.messages(itemId)).map((message) => message.body).join('\n')).toContain('- Reason: The specifying phase failed 3 times');
  });

  it('runs a step again after a pause when its agent hit a rate limit, without handing the item over', async () => {
    // given
    const { store, runner, itemId } = await devyardWithOneReadyItem(
      { pollMs: 10, firstRetryMs: 20, onProblem: () => undefined },
      { description: 'rate-limited once' },
    );

    // when
    runner.start();
    await vi.waitFor(async () => expect((await store.work.item(itemId))?.phase).toBe('needs-input'), { timeout: 10_000 });
    await runner.stop();

    // then
    expect((await store.steps.steps(itemId)).map((step) => [step.phase, step.state, step.failure])).toEqual([
      ['specifying', 'failed', 'rate-limit'],
      ['specifying', 'finished', null],
    ]);
  });

  it('names the error of an agent that wrote no result, and runs the failed step again on request', async () => {
    // given
    const { store, runner, itemId } = await devyardWithOneReadyItem({}, { description: 'login fails once' });
    await runner.tick();
    const handedOver = await store.work.item(itemId);

    // when
    await runner.act(itemId, RUN_FAILED_STEP_AGAIN, {}, 'local');
    await runner.tick();

    // then
    expect(handedOver).toMatchObject({
      phase: 'needs-session',
      note: 'The agent could not log in to its provider: Invalid API key. Please run /login',
    });
    expect((await store.work.item(itemId))?.phase).toBe('needs-input');
    expect((await store.steps.steps(itemId)).map((step) => [step.phase, step.state, step.failure])).toEqual([
      ['specifying', 'failed', 'auth'],
      ['specifying', 'finished', null],
    ]);
  });

  it('marks a step that ran when Devyard stopped as failed when the runner starts', async () => {
    // given
    const { store, runner, itemId } = await devyardWithOneReadyItem();
    await store.work.moveItem(itemId, 'spec-review', '');
    const interrupted = await store.steps.startStep(newTestStep(itemId));

    // when
    runner.start();
    await runner.stop();

    // then
    expect((await store.steps.steps(itemId)).find((step) => step.id === interrupted.id)).toMatchObject({
      state: 'failed',
      failure: 'runtime',
      summary: [STOPPED_STEP_SUMMARY],
    });
  });

  it('stops the agents it let go of and hands their items over as the Stop of a person does', async () => {
    // given
    const { store, runner, itemId } = await devyardWithOneReadyItem();
    await store.work.moveItem(itemId, 'building', '');
    const sleeper = spawn('sleep', ['60'], { detached: true, stdio: 'ignore' });
    const agent = await agentProcessOf(sleeper.pid ?? 0);
    const running = await store.steps.startStep({ ...newTestStep(itemId), phase: 'building', state: 'running', process: agent });

    // when
    await runner.stopRunningAgents(await runner.runningAgentsOnThisHost());

    // then
    await vi.waitFor(async () => expect(await checkGroup(agent)).toBe('gone'));
    expect((await store.steps.steps(itemId)).find((step) => step.id === running.id)).toMatchObject({ state: 'cancelled', outcome: 'stopped' });
    expect(await store.work.item(itemId)).toMatchObject({ phase: 'needs-session' });
  });

  it('takes over the open pull requests of an item before its first step', async () => {
    // given
    const pullRequest: OpenPullRequest = {
      repository: 'acme-web',
      number: 7,
      url: 'https://github.com/acme/acme-web/pull/7',
      title: 'Show the site in the header',
      branch: 'feat/site-header',
      baseBranch: 'main',
      updatedAt: '2026-11-01T10:00:00Z',
      linkedIssue: 'ACME-12',
    };
    const requests: EnvironmentRequest[] = [];
    const workspaces = mkdtempSync(join(tmpdir(), 'devyard-take-over-'));
    const recordingExecutor: Executor = {
      ...directoryExecutor(workspaces),
      ensure: async (request) => {
        requests.push(request);
        return directoryExecutor(workspaces).ensure(request);
      },
    };
    const { store, runner, itemId } = await devyardWithOneReadyItem(
      { codeHostFor: () => codeHostWith([pullRequest]), executorFor: () => recordingExecutor },
      { source: { sourceId: 'source-tracker', externalId: 'ACME-12', url: 'https://tracker.example/issue/ACME-12' } },
    );

    // when
    const problems = await runner.tick();

    // then
    expect(problems).toEqual([]);
    expect(await store.work.item(itemId)).toMatchObject({
      phase: 'needs-input',
      repositories: ['acme-web'],
      takeOver: { checked: true, pullRequests: [pullRequest] },
    });
    expect((await store.steps.steps(itemId)).map((step) => step.phase)).toEqual(['adopting']);
    expect(requests[0]?.repositoryBranches).toEqual({ 'acme-web': 'feat/site-header' });
  });

  it('drops a merged pull request of a stack before a step and works on the branch below it', async () => {
    // given
    const bottom: OpenPullRequest = {
      repository: 'acme-web',
      number: 7,
      url: 'https://github.com/acme/acme-web/pull/7',
      title: 'Show the site in the header',
      branch: 'feat/site-header',
      baseBranch: 'main',
      updatedAt: '2026-11-01T10:00:00Z',
      linkedIssue: 'ACME-12',
    };
    const top: OpenPullRequest = {
      ...bottom,
      number: 8,
      url: 'https://github.com/acme/acme-web/pull/8',
      branch: 'feat/site-colors',
      baseBranch: 'feat/site-header',
    };
    const requests: EnvironmentRequest[] = [];
    const workspaces = mkdtempSync(join(tmpdir(), 'devyard-drop-closed-'));
    const recordingExecutor: Executor = {
      ...directoryExecutor(workspaces),
      ensure: async (request) => {
        requests.push(request);
        return directoryExecutor(workspaces).ensure(request);
      },
    };
    const { store, runner, itemId } = await devyardWithOneReadyItem(
      { codeHostFor: () => codeHostWith([], [top.url]), executorFor: () => recordingExecutor },
      { repositories: ['acme-web'], takeOver: { ...NO_TAKE_OVER, checked: true, pullRequests: [bottom, top] } },
    );

    // when
    await runner.tick();

    // then
    expect((await store.work.item(itemId))?.takeOver.pullRequests).toEqual([bottom]);
    expect(requests[0]?.repositoryBranches).toEqual({ 'acme-web': 'feat/site-header' });
    expect((await store.work.messages(itemId)).map(({ body }) => body).join('\n')).toContain('acme-web #8');
  });

  it('names the branch after the item key when the title has no letters', () => {
    // given
    const item = { key: 'ACME-9', title: '???' };

    // when
    const branch = branchName('feat/{slug}', item);

    // then
    expect(branch).toBe('feat/acme-9');
  });
});
