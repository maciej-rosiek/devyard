import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { AgentDetached, STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import type { AgentProcess } from '../domain/steps.ts';
import type { AdoptedAgent, AgentRun, AgentRunResult, FinishedWhen, ModelUsage } from '../ports/runtime.ts';
import type { CommandLine } from '../ports/sandbox.ts';
import { childEnvironment } from '../shared/child-environment.ts';
import { agentProcessOf, killGroupNow, leaderStartOf } from '../shared/process-group.ts';
import { errorTextOf, failureOf } from './failure.ts';
import type { ProcessExit } from './failure.ts';
import { logSize, logText, plainLines } from './log-file.ts';
import { workerCommandLine } from './worker-command.ts';
import type { LogFormat } from './log-report.ts';

const NOT_STARTED_EXIT = 127;
const TIMEOUT_EXIT = 124;
const SIGNAL_EXIT = 128;
const KILL_GRACE_MS = 5_000;
const OUTPUT_CHECK_MS = 500;
const ADOPT_CHECK_MS = 1_000;
const PLAIN_ERROR_LINES = 20;
const liveGroups = new Set<number>();

export function killRunningAgentsNow(): void {
  for (const group of liveGroups) {
    killGroupNow(group);
  }
}

export async function runAgentProcess(request: AgentRun, format: LogFormat): Promise<Omit<AgentRunResult, 'usage'> & { usage: ModelUsage[] }> {
  if (request.signal?.aborted) {
    throw new Error(STOPPED_STEP_SUMMARY);
  }
  const startedAt = Date.now();
  const logOffset = request.adopt ? 0 : logSize(request.logFile);
  const exit = request.adopt ? await adoptProcess(request, request.adopt) : await spawnLogged(request);
  return runResultOf(request, format, exit, { logOffset, startedAt });
}

export function runResultOf(
  request: AgentRun,
  format: LogFormat,
  exit: ProcessExit,
  { logOffset, startedAt }: { logOffset: number; startedAt: number },
): Omit<AgentRunResult, 'usage'> & { usage: ModelUsage[] } {
  if (request.signal?.aborted) {
    throw new Error(STOPPED_STEP_SUMMARY);
  }
  const text = logText(request.logFile, logOffset);
  const report = format.report(text);
  const failure = failureOf(exit, report.failed, [...report.errors, ...plainLines(text).slice(-PLAIN_ERROR_LINES)]);
  return {
    exitCode: exit.exitCode,
    usage: report.usage,
    turns: report.turns,
    durationMs: Date.now() - startedAt,
    failure,
    error: failure === null ? '' : errorTextOf(report.errors),
  };
}

async function spawnLogged(request: AgentRun): Promise<ProcessExit> {
  const { workingDir, logFile, sandbox } = request;
  mkdirSync(dirname(logFile), { recursive: true });
  const command = workerCommandLine(request);
  const prepared = sandbox
    ? await sandbox.prepare(command, workingDir, 'agent')
    : { ...command, env: childEnvironment(), finish: async () => undefined };
  try {
    return await spawnPrepared(request, prepared);
  } finally {
    await prepared.finish();
  }
}

export interface WatchedRun {
  group: number | null;
  exited: Promise<ProcessEnd>;
  startedAt: number;
  cancel(): void;
}

export interface ProcessEnd {
  started: boolean;
  code: number | null;
  error: string;
}

function spawnPrepared(request: AgentRun, { program, args, env }: CommandLine & { env: NodeJS.ProcessEnv }): Promise<ProcessExit> {
  const output = openSync(request.logFile, 'a');
  let child: ChildProcess;
  try {
    child = spawn(program, args, { cwd: request.workingDir, env, stdio: ['ignore', output, output], detached: true });
  } finally {
    closeSync(output);
  }
  const group = child.pid ?? null;
  if (group !== null) {
    void agentProcessOf(group).then((started) => request.onStarted?.(started));
  }
  const exited = new Promise<ProcessEnd>((resolve) => {
    child.on('error', (error) => resolve({ started: false, code: NOT_STARTED_EXIT, error: `Devyard cannot start '${program}': ${error.message}\n` }));
    child.on('exit', (code) => {
      if (group !== null) {
        signalGroup(group, 'SIGTERM');
      }
      resolve({ started: true, code, error: '' });
    });
  });
  return watch(request, { group, exited, startedAt: Date.now(), cancel: () => undefined });
}

function adoptProcess(request: AgentRun, { process: agent, startedAt }: AdoptedAgent): Promise<ProcessExit> {
  let cancelled = false;
  const exited = (async (): Promise<ProcessEnd> => {
    while (!cancelled && agent !== null && (await leaderRuns(agent))) {
      await new Promise((resolve) => setTimeout(resolve, ADOPT_CHECK_MS));
    }
    if (agent !== null) {
      signalGroup(agent.group, 'SIGTERM');
    }
    return { started: true, code: null, error: '' };
  })();
  return watch(request, {
    group: agent?.group ?? null,
    exited,
    startedAt: Date.parse(startedAt),
    cancel: () => {
      cancelled = true;
    },
  });
}

async function leaderRuns(agent: AgentProcess): Promise<boolean> {
  return agent.leaderStart !== '' && (await leaderStartOf(agent.group)) === agent.leaderStart;
}

export function watch(request: AgentRun, run: WatchedRun): Promise<ProcessExit> {
  const { logFile, timeoutMs, onOutput, signal, detach, finishedWhen } = request;
  return new Promise((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let endedQuiet = false;
    let size = logSize(logFile);
    let lastOutputAt = Date.now();
    const stop = (): void => {
      if (run.group !== null) {
        stopGroupSoon(run.group);
      }
    };
    const quietMs = finishedWhen?.quietMs ?? 0;
    const outputWatch = setInterval(() => {
      const now = logSize(logFile);
      if (now !== size) {
        size = now;
        lastOutputAt = Date.now();
        onOutput(new Date().toISOString());
      }
      if (finishedWhen && quietMs > 0 && Date.now() - lastOutputAt >= quietMs && hasReadableResult(finishedWhen)) {
        endedQuiet = true;
        stop();
      }
    }, OUTPUT_CHECK_MS);
    const timer = setTimeout(
      () => {
        timedOut = true;
        stop();
      },
      Math.max(0, timeoutMs - (Date.now() - run.startedAt)),
    );
    const end = (): void => {
      settled = true;
      clearInterval(outputWatch);
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      detach?.removeEventListener('abort', letGo);
      if (run.group !== null) {
        liveGroups.delete(run.group);
      }
      run.cancel();
    };
    const letGo = (): void => {
      if (!settled) {
        end();
        reject(new AgentDetached());
      }
    };
    if (run.group !== null) {
      liveGroups.add(run.group);
    }
    signal?.addEventListener('abort', stop, { once: true });
    detach?.addEventListener('abort', letGo, { once: true });
    void run.exited.then((ended) => {
      if (settled) {
        return;
      }
      end();
      if (logSize(logFile) !== size) {
        onOutput(new Date().toISOString());
      }
      appendFileSync(logFile, `${ended.error}${closingLine(timedOut, endedQuiet, timeoutMs, finishedWhen)}`);
      const resultWritten = finishedWhen !== undefined && hasReadableResult(finishedWhen);
      const exitCode = !ended.started
        ? NOT_STARTED_EXIT
        : timedOut
          ? TIMEOUT_EXIT
          : endedQuiet
            ? 0
            : (ended.code ?? (resultWritten ? 0 : SIGNAL_EXIT));
      resolve({ exitCode, started: ended.started, timedOut });
    });
  });
}

function closingLine(timedOut: boolean, endedQuiet: boolean, timeoutMs: number, finishedWhen: FinishedWhen | undefined): string {
  if (timedOut) {
    return `Devyard stopped the agent after ${Math.round(timeoutMs / 1000)} seconds.\n`;
  }
  if (endedQuiet && finishedWhen) {
    return `Devyard ended the agent: it had written its result, and its output was quiet for ${Math.round(finishedWhen.quietMs / 1000)} seconds.\n`;
  }
  return '';
}

function hasReadableResult({ resultFile }: FinishedWhen): boolean {
  if (!existsSync(resultFile)) {
    return false;
  }
  try {
    JSON.parse(readFileSync(resultFile, 'utf8'));
    return true;
  } catch {
    return false;
  }
}

function signalGroup(group: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-group, signal);
  } catch {
    return;
  }
}

function stopGroupSoon(group: number): void {
  signalGroup(group, 'SIGTERM');
  setTimeout(() => signalGroup(group, 'SIGKILL'), KILL_GRACE_MS).unref();
}
