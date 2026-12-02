import type { AgentProcess } from '../domain/steps.ts';
import type { ModelUsage } from '../ports/runtime.ts';
import type { SessionEvent, TurnEnd } from '../ports/session.ts';
import { leaderGone } from '../shared/process-group.ts';
import { jsonOfLine, logSize, logText } from './log-file.ts';
import { pricedByReport, sumByModel } from './log-report.ts';
import {
  acceptedLineSchema,
  errorLineSchema,
  exitLineSchema,
  idleLineSchema,
  messageLineSchema,
  sessionLineSchema,
  steeredLineSchema,
  stopLineSchema,
  turnLineSchema,
  usageLineSchema,
} from './pi-worker/log-lines.ts';
import { workerLog } from './worker-log.ts';

const FOLLOW_EVERY_MS = 100;
const LIVENESS_EVERY_MS = 500;
const ABORTED = 'aborted';

type LoggedEvent =
  | Exclude<SessionEvent, { type: 'stop' }>
  | { type: 'usage'; usage: ModelUsage }
  | Omit<Extract<SessionEvent, { type: 'stop' }>, 'usage'>;

export function sessionEventsOf(line: string): LoggedEvent[] {
  const event = jsonOfLine(line);
  if (!event) {
    return [];
  }
  const session = sessionLineSchema.safeParse(event);
  if (session.success) {
    return [{ type: 'opened', sessionId: session.data.sessionId, resumed: session.data.resumed }];
  }
  const accepted = acceptedLineSchema.safeParse(event);
  if (accepted.success) {
    return [{ type: 'accepted', id: accepted.data.id, command: accepted.data.command }];
  }
  const turn = turnLineSchema.safeParse(event);
  if (turn.success) {
    return [{ type: 'turn', id: turn.data.id, origin: turn.data.origin }];
  }
  const steered = steeredLineSchema.safeParse(event);
  if (steered.success) {
    return [{ type: 'steered', id: steered.data.id }];
  }
  const stop = stopLineSchema.safeParse(event);
  if (stop.success) {
    return [{ type: 'stop', id: stop.data.id, end: turnEndOf(stop.data.status, stop.data.reason), reason: stop.data.reason }];
  }
  if (idleLineSchema.safeParse(event).success) {
    return [{ type: 'idle' }];
  }
  const exit = exitLineSchema.safeParse(event);
  if (exit.success) {
    return [{ type: 'exit', code: exit.data.code, end: exit.data.end }];
  }
  const error = errorLineSchema.safeParse(event);
  if (error.success) {
    return [{ type: 'error', message: error.data.message }];
  }
  const message = messageLineSchema.safeParse(event);
  if (message.success) {
    return [{ type: 'message', text: message.data.text }];
  }
  const usage = usageLineSchema.safeParse(event);
  if (usage.success) {
    const { model, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, costUsd } = usage.data;
    return [{ type: 'usage', usage: { model, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, costUsd } }];
  }
  return workerLog.describe(event).map((activity) => ({ type: 'activity', line: activity }));
}

export async function* followedEvents(
  logFile: string,
  host: AgentProcess | null,
  onHostGone: () => Promise<void>,
  signal?: AbortSignal,
): AsyncGenerator<SessionEvent> {
  let offset = 0;
  let exited = false;
  let gone = false;
  let checkedAt = 0;
  let turnUsage: ModelUsage[] = [];
  for (;;) {
    if (signal?.aborted) {
      return;
    }
    const text = logSize(logFile) > offset ? logText(logFile, offset) : '';
    const end = text.lastIndexOf('\n');
    if (end !== -1) {
      const complete = text.slice(0, end + 1);
      offset += Buffer.byteLength(complete);
      for (const event of complete.split('\n').flatMap(sessionEventsOf)) {
        exited = event.type === 'exit';
        if (event.type === 'usage') {
          turnUsage.push(event.usage);
        } else if (event.type === 'stop') {
          yield { ...event, usage: sumByModel(turnUsage).map(pricedByReport) };
          turnUsage = [];
        } else {
          yield event;
        }
      }
      continue;
    }
    if (gone || (host === null && exited)) {
      await onHostGone();
      return;
    }
    if (host !== null && Date.now() - checkedAt >= LIVENESS_EVERY_MS) {
      checkedAt = Date.now();
      gone = await leaderGone(host);
      if (gone) {
        stopGroup(host.group);
        continue;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, FOLLOW_EVERY_MS));
  }
}

function turnEndOf(status: 'done' | 'unanswered', reason: string): TurnEnd {
  if (status === 'done') {
    return 'ended';
  }
  return reason === ABORTED ? 'cancelled' : 'failed';
}

function stopGroup(group: number): void {
  try {
    process.kill(-group, 'SIGTERM');
  } catch {
    return;
  }
}
