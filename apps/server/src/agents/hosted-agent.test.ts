import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vite-plus/test';
import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import { NO_AGENT_TOOLS } from '../domain/agent-tools.ts';
import type { AgentProfile } from '../domain/tenancy.ts';
import type { AgentRun } from '../ports/runtime.ts';
import { hostedAgent } from './hosted-agent.ts';
import { jsonEvents } from './log-file.ts';
import { TEST_PROVIDERS_VARIABLE } from './pi-worker/providers.ts';

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fileURLToPath(new URL('./fixtures/fake-model.ts', import.meta.url)));

const profile: AgentProfile = {
  name: 'fake',
  provider: 'fake',
  default: { model: 'fake-model', effort: 'low' },
  fast: { model: '', effort: '' },
  models: [],
  efforts: [],
  declaredProvider: null,
  tools: NO_AGENT_TOOLS,
  workerVariables: [],
};

function agentRun(
  prompt: string,
  { timeoutMs = 20_000, resumeSession, model = 'fake-model' }: { timeoutMs?: number; resumeSession?: string; model?: string } = {},
): AgentRun {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-agent-'));
  return {
    profile,
    model,
    effort: 'low',
    workingDir: dir,
    prompt,
    resumeSession,
    logFile: join(dir, 'steps', 'agent.log'),
    timeoutMs,
    onOutput: () => undefined,
  };
}

function processRuns(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('the hosted agent', () => {
  it('runs a prompt in its own worker, which uses its tools, and reads its log', async () => {
    // given
    const request = agentRun('write hello.txt');

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result).toMatchObject({ exitCode: 0, failure: null, turns: 2 });
    expect(result.usage).toEqual([expect.objectContaining({ model: 'fake-model', costSource: 'reported' })]);
    expect(readFileSync(join(request.workingDir, 'hello.txt'), 'utf8')).toBe('hi');
    expect(hostedAgent.activity(request.logFile)).toEqual(['Done', 'write: hello.txt', 'Writing the file']);
    const lines = jsonEvents(readFileSync(request.logFile, 'utf8'));
    expect(lines[0]).toEqual({ type: 'session', sessionId: hostedAgent.sessionOf(request.logFile), resumed: false });
    expect(lines.at(-1)).toEqual({ type: 'stop', id: null, status: 'done', reason: '' });
  });

  it('runs on the default model of the profile when the provider has no model of the stored choice', async () => {
    // given
    const request = agentRun('write hello.txt', { model: 'opus' });

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    expect(result.usage).toEqual([expect.objectContaining({ model: 'fake-model' })]);
    expect(readFileSync(request.logFile, 'utf8')).toContain('the provider fake has no model opus, so this run uses fake-model');
  });

  it('names a model that the provider does not have as a failure of the runtime', async () => {
    // given
    const request = {
      ...agentRun('write hello.txt', { model: 'missing-model' }),
      profile: { ...profile, default: { model: 'missing-model', effort: 'low' } },
    };

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result).toMatchObject({ exitCode: 1, failure: 'runtime', error: 'the provider fake has no model missing-model' });
  });

  it('resumes the session of an earlier run, so the next prompt joins the same conversation', async () => {
    // given
    const first = agentRun('write hello.txt');
    await hostedAgent.run(first);
    const session = hostedAgent.sessionOf(first.logFile);

    // when
    const second = agentRun('write it again', { resumeSession: session });
    const result = await hostedAgent.run(second);

    // then
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    expect(jsonEvents(readFileSync(second.logFile, 'utf8'))[0]).toEqual({ type: 'session', sessionId: session, resumed: true });
  });

  it('logs that the model thought, without the text of the thinking', async () => {
    // given
    const request = agentRun('think');

    // when
    const result = await hostedAgent.run(request);

    // then
    const log = readFileSync(request.logFile, 'utf8');
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    expect(jsonEvents(log)).toContainEqual({ type: 'thinking', model: 'fake-model', tokens: null });
    expect(log).not.toContain('the private plan');
  });

  it('takes a run over the limits of the plan for a rate limit, so the runner runs the step again later', async () => {
    // given
    const request = agentRun('over the plan limit');

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result).toMatchObject({ exitCode: 1, failure: 'rate-limit' });
    expect(result.error).toContain('charged to Claude usage credits');
    expect(jsonEvents(readFileSync(request.logFile, 'utf8'))).toContainEqual({ type: 'rate-limit', status: 'rejected', resetsAt: 1_900_000_000 });
  });

  it('takes a Cloudflare block for an error of the provider and names it in one line', async () => {
    // given
    const request = agentRun('cloudflare');

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result).toMatchObject({
      exitCode: 1,
      failure: 'provider',
      error: 'Failed to authenticate. API Error: 403 Attention Required! | Cloudflare',
    });
  });

  it('stops an agent that runs longer than its timeout', async () => {
    // given
    const request = agentRun('hang', { timeoutMs: 3_000 });

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result).toMatchObject({ exitCode: 124, failure: 'timeout' });
    expect(readFileSync(request.logFile, 'utf8')).toContain('Devyard stopped the agent');
  });

  it('ends the commands of the tools of an agent that runs longer than its timeout', async () => {
    // given
    const request = agentRun('long command', { timeoutMs: 3_000 });

    // when
    await hostedAgent.run(request);

    // then
    const commandPid = Number(readFileSync(join(request.workingDir, 'command.pid'), 'utf8'));
    expect(processRuns(commandPid)).toBe(false);
  });

  it('stops the process group of the agent when Devyard stops', async () => {
    // given
    const stopping = new AbortController();
    const request = { ...agentRun('hang'), signal: stopping.signal };
    setTimeout(() => stopping.abort(), 1_000);

    // when
    const run = hostedAgent.run(request);

    // then
    await expect(run).rejects.toThrow(STOPPED_STEP_SUMMARY);
  });

  it('ends an agent that wrote its result and then went quiet', async () => {
    // given
    const base = agentRun('result then quiet');
    const request = { ...base, finishedWhen: { resultFile: join(base.workingDir, '.devyard', 'result.json'), quietMs: 500 } };

    // when
    const result = await hostedAgent.run(request);

    // then
    expect(result.exitCode).toBe(0);
    expect(readFileSync(request.logFile, 'utf8')).toContain('Devyard ended the agent');
  });

  it('keeps the Devyard settings out of the environment of the agent', async () => {
    // given
    vi.stubEnv('DEVYARD_DATABASE_URL', 'postgres://devyard:secret@localhost/devyard');
    const request = agentRun('environment');

    // when
    await hostedAgent.run(request);

    // then
    expect(environmentOf(request)).toContain('DEVYARD_DATABASE_URL: unset');
  });

  it('labels the agent devyard, turns the Artifact tools off and leaves out the Claude Code session that started Devyard', async () => {
    // given
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv('CLAUDE_CODE_DISABLE_ARTIFACT', undefined);
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', 'cli');
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'host-session');
    const request = agentRun('environment');

    // when
    await hostedAgent.run(request);

    // then
    const environment = environmentOf(request);
    expect(environment).toContain('CLAUDE_CODE_ENTRYPOINT: devyard');
    expect(environment).toContain('CLAUDE_CODE_DISABLE_ARTIFACT: 1');
    expect(environment).toContain('CLAUDE_CODE_SESSION_ID: unset');
  });

  it('keeps the Claude Code settings that the operator set', async () => {
    // given
    vi.stubEnv('CLAUDECODE', undefined);
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', 'operator-label');
    vi.stubEnv('CLAUDE_CODE_DISABLE_ARTIFACT', '0');
    const request = agentRun('environment');

    // when
    await hostedAgent.run(request);

    // then
    const environment = environmentOf(request);
    expect(environment).toContain('CLAUDE_CODE_ENTRYPOINT: operator-label');
    expect(environment).toContain('CLAUDE_CODE_DISABLE_ARTIFACT: 0');
  });
});

function environmentOf(request: AgentRun): string {
  const file = join(request.workingDir, 'environment.txt');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}
