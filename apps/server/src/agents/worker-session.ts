import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AgentProcess } from '../domain/steps.ts';
import type { AgentSession, SentCommand, SessionHandle, SessionStart } from '../ports/session.ts';
import { childEnvironment } from '../shared/child-environment.ts';
import { agentProcessOf } from '../shared/process-group.ts';
import { jsonEvents, jsonOfLine, logHead, logText, sessionIdOf } from './log-file.ts';
import { controlLineSchema } from './pi-worker/control-file.ts';
import { acceptedLineSchema } from './pi-worker/log-lines.ts';
import { workerCommandLine } from './worker-command.ts';
import { followedEvents } from './worker-session-events.ts';

const CONTROL_FILE = 'control.jsonl';
const SESSION_HEAD_BYTES = 256 * 1024;

export const workerSession: AgentSession = {
  kind: 'pi',
  open: openSession,
  attach: ({ logFile, process }) => sessionHandle(logFile, process, async () => undefined),
  hosted: (logFile) => existsSync(controlFileOf(logFile)),
};

function controlFileOf(logFile: string): string {
  return join(dirname(logFile), CONTROL_FILE);
}

async function openSession(start: SessionStart): Promise<SessionHandle> {
  const { workingDir, logFile, sandbox, idleMinutes } = start;
  mkdirSync(dirname(logFile), { recursive: true });
  const controlFile = controlFileOf(logFile);
  if (!existsSync(controlFile)) {
    writeFileSync(controlFile, '');
  }
  const lastAccepted = lastAcceptedCommand(logFile);
  const command = workerCommandLine(start, [
    '--control',
    controlFile,
    ...(lastAccepted === '' ? [] : ['--after', lastAccepted]),
    ...(idleMinutes === undefined ? [] : ['--idle-minutes', String(idleMinutes)]),
  ]);
  const prepared = sandbox
    ? await sandbox.prepare(command, workingDir, 'agent')
    : { ...command, env: childEnvironment(), finish: async () => undefined };
  const output = openSync(logFile, 'a');
  let child: ChildProcess;
  try {
    child = spawn(prepared.program, prepared.args, { cwd: workingDir, env: prepared.env, stdio: ['ignore', output, output], detached: true });
  } finally {
    closeSync(output);
  }
  try {
    await spawned(child, prepared.program);
  } catch (error) {
    await prepared.finish();
    throw error;
  }
  child.unref();
  const host = child.pid === undefined ? null : await agentProcessOf(child.pid);
  return sessionHandle(logFile, host, prepared.finish);
}

function sessionHandle(logFile: string, host: AgentProcess | null, finish: () => Promise<void>): SessionHandle {
  let finished: Promise<void> | null = null;
  const finishOnce = (): Promise<void> => (finished ??= finish());
  return {
    logFile,
    process: host,
    send: (command) => {
      const id = randomUUID();
      appendFileSync(controlFileOf(logFile), `${JSON.stringify({ id, command })}\n`);
      return id;
    },
    sent: () => sentCommands(controlFileOf(logFile)),
    events: (signal) => followedEvents(logFile, host, finishOnce, signal),
    sessionId: () => sessionIdOf(logHead(logFile, SESSION_HEAD_BYTES), ['sessionId']),
  };
}

function sentCommands(controlFile: string): SentCommand[] {
  if (!existsSync(controlFile)) {
    return [];
  }
  return readFileSync(controlFile, 'utf8')
    .split('\n')
    .flatMap((line) => {
      const parsed = controlLineSchema.safeParse(jsonOfLine(line));
      return parsed.success ? [parsed.data] : [];
    });
}

function lastAcceptedCommand(logFile: string): string {
  const accepted = jsonEvents(logText(logFile)).flatMap((event) => {
    const control = acceptedLineSchema.safeParse(event);
    return control.success ? [control.data.id] : [];
  });
  return accepted.at(-1) ?? '';
}

function spawned(child: ChildProcess, program: string): Promise<void> {
  return new Promise((resolve, reject) => {
    child.once('spawn', () => resolve());
    child.once('error', (error) => reject(new Error(`Devyard cannot start '${program}': ${error.message}`)));
  });
}
