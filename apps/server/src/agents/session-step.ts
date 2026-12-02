import type { AgentRun, AgentRunResult, ModelUsage, StepTurns } from '../ports/runtime.ts';
import type { AgentSession, SessionCommand, SessionHandle, TurnEnd } from '../ports/session.ts';
import { errorMessage } from '../shared/errors.ts';
import { logSize } from './log-file.ts';
import type { LogFormat } from './log-report.ts';
import { runResultOf, watch } from './process.ts';
import type { ProcessEnd } from './process.ts';

const NOT_STARTED_EXIT = 127;
const STARTING_TURN = null;

export async function runSessionStep(
  session: AgentSession,
  format: LogFormat,
  request: AgentRun,
  turns: StepTurns,
): Promise<Omit<AgentRunResult, 'usage'> & { usage: ModelUsage[] }> {
  const startedAt = Date.now();
  const logOffset = request.adopt ? 0 : logSize(request.logFile);
  const following = new AbortController();
  const opened = await handleOf(session, request);
  if (opened.kind === 'failed') {
    const exit = await watch(request, { group: null, exited: Promise.resolve(notStarted(opened.error)), startedAt, cancel: () => undefined });
    return runResultOf(request, format, exit, { logOffset, startedAt });
  }
  const { handle } = opened;
  if (!request.adopt && handle.process !== null) {
    request.onStarted?.(handle.process);
  }
  const exit = await watch(request, {
    group: handle.process?.group ?? null,
    exited: driveTurns(handle, turns, following.signal),
    startedAt: request.adopt ? Date.parse(request.adopt.startedAt) : startedAt,
    cancel: () => following.abort(),
  });
  return runResultOf(request, format, exit, { logOffset, startedAt });
}

type OpenedHandle = { kind: 'opened'; handle: SessionHandle } | { kind: 'failed'; error: string };

async function handleOf(session: AgentSession, request: AgentRun): Promise<OpenedHandle> {
  const { adopt, logFile, profile, model, effort, workingDir, prompt, promptFile, resumeSession, sandbox } = request;
  if (adopt) {
    return { kind: 'opened', handle: session.attach({ logFile, process: adopt.process }) };
  }
  try {
    return {
      kind: 'opened',
      handle: await session.open({ profile, model, effort, workingDir, prompt, promptFile, resumeSession, sandbox, logFile }),
    };
  } catch (error) {
    return { kind: 'failed', error: errorMessage(error) };
  }
}

async function driveTurns(handle: SessionHandle, turns: StepTurns, signal: AbortSignal): Promise<ProcessEnd> {
  const sent = handle.sent();
  const outstanding = new Set<string | null>([STARTING_TURN, ...sent.filter(({ command }) => opensTurn(command)).map(({ id }) => id)]);
  let closing = sent.some(({ command }) => command.type === 'close');
  let running = false;
  let lastTurn: TurnEnd = 'ended';
  let exitCode: number | null = null;
  const send = (command: SessionCommand): void => {
    const id = handle.send(command);
    if (opensTurn(command)) {
      outstanding.add(id);
    }
  };
  turns.live({ closing: () => closing, steer: (text) => send({ type: 'steer', text }) });
  for await (const event of handle.events(signal)) {
    if (event.type === 'turn') {
      running = true;
    } else if (event.type === 'steered') {
      outstanding.delete(event.id);
    } else if (event.type === 'exit') {
      exitCode = event.code;
    } else if (event.type === 'stop') {
      outstanding.delete(event.id);
      running = false;
      lastTurn = event.end;
    }
    if ((event.type === 'stop' || event.type === 'steered') && !running && outstanding.size === 0 && !closing) {
      const next = await turns.afterTurns(lastTurn).catch(() => null);
      if (next !== null) {
        send({ type: 'prompt', text: next });
      } else if (outstanding.size === 0) {
        closing = true;
        handle.send({ type: 'close' });
      }
    }
  }
  return { started: true, code: exitCode, error: '' };
}

function opensTurn({ type }: SessionCommand): boolean {
  return type === 'prompt' || type === 'steer';
}

function notStarted(message: string): ProcessEnd {
  return { started: false, code: NOT_STARTED_EXIT, error: `${message}\n` };
}
