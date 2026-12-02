import { z } from 'zod';
import { PULL_REQUEST_STATES } from '../domain/triggers.ts';
import type { PullRequestCursor, PullRequestState, WatchedItem } from '../domain/triggers.ts';

const legacyKeys = z.object({
  lastPolledAt: z.string().nullable(),
  handled: z.record(z.string(), z.array(z.string())),
});

const CHECKS_PREFIX = 'checks:';
const STATE_PREFIX = 'state:';

function splitLast(key: string, prefix: string): [string, string] | undefined {
  const rest = key.slice(prefix.length);
  const at = rest.lastIndexOf(':');
  return at <= 0 ? undefined : [rest.slice(0, at), rest.slice(at + 1)];
}

function stateOf(value: string): PullRequestState | undefined {
  return PULL_REQUEST_STATES.find((state) => state === value);
}

function cursorsOf(keys: string[], handledBefore: string): Record<string, PullRequestCursor> {
  const cursors: Record<string, PullRequestCursor> = {};
  const cursorOf = (url: string): PullRequestCursor => {
    const cursor = cursors[url] ?? { notesUpTo: handledBefore, notesAtNewest: [], reportedFailedChecksOf: '', reportedState: 'open', updatedAt: '' };
    cursors[url] = cursor;
    return cursor;
  };
  for (const key of keys) {
    const checks = key.startsWith(CHECKS_PREFIX) ? splitLast(key, CHECKS_PREFIX) : undefined;
    if (checks) {
      cursorOf(checks[0]).reportedFailedChecksOf = checks[1];
    }
    const state = key.startsWith(STATE_PREFIX) ? splitLast(key, STATE_PREFIX) : undefined;
    const reported = state ? stateOf(state[1]) : undefined;
    if (state && reported) {
      cursorOf(state[0]).reportedState = reported;
    }
  }
  return cursors;
}

export function withWatchedItems(stored: unknown): unknown {
  if (typeof stored !== 'object' || stored === null || 'watched' in stored) {
    return stored;
  }
  const legacy = legacyKeys.safeParse(stored);
  if (!legacy.success) {
    return { ...stored, watched: {} };
  }
  const handledBefore = legacy.data.lastPolledAt ?? '';
  const watched: Record<string, WatchedItem> = Object.fromEntries(
    Object.entries(legacy.data.handled).map(([itemId, keys]) => [itemId, { handledBefore, pullRequests: cursorsOf(keys, handledBefore) }]),
  );
  return { ...stored, watched };
}
