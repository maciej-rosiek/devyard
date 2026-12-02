import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { ConversationIdle } from '@earendil-works/pi-durable';
import type { Conversation, SettledSubmissionRecord, Submission } from '@earendil-works/pi-durable';
import type { SessionEnd, TurnOrigin } from '../../ports/session.ts';
import { errorMessage } from '../../shared/errors.ts';
import { followControl } from './control-file.ts';
import type { ControlLine } from './control-file.ts';
import type { WorkerLine } from './log-lines.ts';

const context = BACKGROUND_CONTEXT;
const FAILED_EXIT = 1;
const CLOSE_GRACE_MS = 10_000;

export interface SessionControl {
  file: string;
  after: string;
  idleMs: number;
}

export interface HostExit {
  code: number;
  end: SessionEnd;
}

interface HostedTurn {
  id: string | null;
  text: string;
  origin: TurnOrigin;
}

interface RunningTurn {
  settlements: Promise<SettledSubmissionRecord | null>[];
  done: Promise<void>;
}

interface Host {
  root: Conversation;
  write(line: WorkerLine): void;
  flush(): Promise<void>;
  queue: HostedTurn[];
  running: RunningTurn | null;
  waiting: boolean;
  closing: boolean;
  lastStatus: SettledSubmissionRecord['status'] | null;
  touch(): void;
  finish(exit: HostExit): void;
}

type HostParts = Pick<Host, 'root' | 'write' | 'flush'>;

export async function runOnePrompt(parts: HostParts, prompt: string): Promise<number> {
  const host = hostOf(
    parts,
    () => undefined,
    () => undefined,
  );
  await runTurn(host, { id: null, text: prompt, origin: 'prompt' });
  return host.lastStatus === 'done' ? 0 : FAILED_EXIT;
}

export async function hostSession(parts: HostParts, prompt: string, control: SessionControl): Promise<HostExit> {
  let idleTimer: NodeJS.Timeout | undefined;
  let finish: (exit: HostExit) => void = () => undefined;
  const finished = new Promise<HostExit>((resolve) => {
    finish = resolve;
  });
  const host = hostOf(
    parts,
    () => {
      clearTimeout(idleTimer);
      if (control.idleMs > 0) {
        idleTimer = setTimeout(() => (host.running ? host.touch() : finish({ code: 0, end: 'idle' })), control.idleMs);
      }
    },
    (exit) => finish(exit),
  );
  if (prompt.trim() === '') {
    waitForCommands(host);
  } else {
    host.queue.push({ id: null, text: prompt, origin: 'prompt' });
    void drain(host);
  }
  const stopFollowing = followControl(control.file, control.after, {
    onLine: (line) => take(host, line),
    onBadLine: (message) => parts.write({ type: 'error', message }),
  });
  host.touch();
  const exit = await finished;
  stopFollowing();
  clearTimeout(idleTimer);
  return exit;
}

function hostOf(parts: HostParts, touch: () => void, finish: (exit: HostExit) => void): Host {
  return { ...parts, queue: [], running: null, waiting: false, closing: false, lastStatus: null, touch, finish };
}

function take(host: Host, { id, command }: ControlLine): void {
  host.touch();
  host.write({ type: 'control', id, command });
  if (host.closing) {
    return;
  }
  if (command.type === 'prompt') {
    host.queue.push({ id, text: command.text, origin: 'prompt' });
    void drain(host);
  } else if (command.type === 'cancel') {
    void cancelRunning(host);
  } else if (command.type === 'steer') {
    steer(host, id, command.text);
  } else {
    void close(host);
  }
}

function waitForCommands(host: Host): void {
  if (!host.waiting && !host.closing && !host.running && host.queue.length === 0) {
    host.waiting = true;
    host.write({ type: 'idle' });
  }
}

async function drain(host: Host): Promise<void> {
  if (host.running || host.closing) {
    return;
  }
  const turn = host.queue.shift();
  if (!turn) {
    return;
  }
  await runTurn(host, turn);
  host.touch();
  waitForCommands(host);
  void drain(host);
}

async function runTurn(host: Host, { id, text, origin }: HostedTurn): Promise<void> {
  host.waiting = false;
  host.write({ type: 'turn', id, origin });
  let ended: () => void = () => undefined;
  const running: RunningTurn = {
    settlements: [settlementOf(host, host.root.submit({ type: 'input', content: text }, context))],
    done: new Promise((resolve) => {
      ended = resolve;
    }),
  };
  host.running = running;
  const settled = await allSettled(running);
  await host.flush();
  host.lastStatus = settled?.status ?? 'unanswered';
  host.write({ type: 'stop', id, status: host.lastStatus, reason: settled === null ? 'the turn did not start' : (settled.reason ?? '') });
  host.running = null;
  ended();
}

function settlementOf(host: Host, submitted: Promise<Submission>): Promise<SettledSubmissionRecord | null> {
  return submitted.then(
    (submission) => submission.wait(context),
    (error: unknown) => {
      host.write({ type: 'error', message: errorMessage(error) });
      return null;
    },
  );
}

async function allSettled(running: RunningTurn): Promise<SettledSubmissionRecord | null> {
  for (;;) {
    const count = running.settlements.length;
    const settled = await Promise.all(running.settlements);
    if (running.settlements.length === count) {
      return settled.findLast((record) => record !== null) ?? null;
    }
  }
}

function steer(host: Host, id: string, text: string): void {
  const turn: HostedTurn = { id, text, origin: 'steer' };
  const { running } = host;
  if (!running) {
    host.queue.unshift(turn);
    void drain(host);
    return;
  }
  const submitted = host.root.submit({ type: 'input', content: text, whenBusy: 'steer', whenIdle: 'reject' }, context);
  running.settlements.push(
    submitted.then(
      (submission) => {
        host.write({ type: 'steered', id });
        return submission.wait(context);
      },
      (error: unknown) => {
        if (!(error instanceof ConversationIdle)) {
          host.write({ type: 'error', message: errorMessage(error) });
        }
        host.queue.unshift(turn);
        return null;
      },
    ),
  );
}

async function cancelRunning(host: Host): Promise<void> {
  if (!host.running) {
    return;
  }
  try {
    await host.root.abort(context);
  } catch (error) {
    host.write({ type: 'error', message: errorMessage(error) });
  }
}

async function close(host: Host): Promise<void> {
  host.closing = true;
  host.queue.length = 0;
  const { running } = host;
  if (running) {
    await cancelRunning(host);
    await Promise.race([running.done, new Promise((resolve) => setTimeout(resolve, CLOSE_GRACE_MS).unref())]);
  }
  host.finish({ code: 0, end: 'close' });
}
