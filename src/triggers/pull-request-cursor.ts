import type { PullRequestCursor, PullRequestEventKind } from '../domain/triggers.ts';
import type { Item } from '../domain/work.ts';
import type { PullRequestActivity, PullRequestNote } from '../ports/code-host.ts';

const QUOTE_LENGTH = 600;

export interface PullRequestEvent {
  kind: PullRequestEventKind;
  text: string;
}

export interface Observation {
  events: PullRequestEvent[];
  cursor: PullRequestCursor;
}

function timeOf(text: string): number {
  return text === '' ? Number.NEGATIVE_INFINITY : Date.parse(text);
}

function latest(first: string, second: string): string {
  return timeOf(second) > timeOf(first) ? second : first;
}

function quoted(body: string): string {
  const short = body.trim().length > QUOTE_LENGTH ? `${body.trim().slice(0, QUOTE_LENGTH)}...` : body.trim();
  return short
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

function noteEvents(note: PullRequestNote): PullRequestEvent[] {
  if (note.kind === 'changes-requested') {
    return [{ kind: 'changes-requested', text: `${note.author} requested changes on ${note.url}:\n\n${quoted(note.body)}` }];
  }
  if (note.kind === 'comment' && note.body.trim() !== '') {
    return [{ kind: 'review-comment', text: `${note.author} commented on ${note.url}:\n\n${quoted(note.body)}` }];
  }
  return [];
}

export function linkedAtOf(item: Item, url: string, now: string): string {
  const takenOver = item.takeOver.pullRequests.some((pullRequest) => pullRequest.url === url);
  if (!takenOver) {
    return item.createdAt;
  }
  return item.takeOver.checkedAt === '' ? now : item.takeOver.checkedAt;
}

export function newCursor(linkedAt: string, handledBefore: string): PullRequestCursor {
  return { notesUpTo: latest(linkedAt, handledBefore), notesAtNewest: [], reportedFailedChecksOf: '', reportedState: 'open', updatedAt: '' };
}

export function observe(activity: PullRequestActivity, cursor: PullRequestCursor): Observation {
  const { url } = activity;
  const events: PullRequestEvent[] = [];
  if (activity.state !== cursor.reportedState && activity.state !== 'open') {
    events.push({ kind: activity.state, text: `${url} was ${activity.state}.` });
  }
  const failing = activity.failedChecks.length > 0 && activity.headSha !== cursor.reportedFailedChecksOf;
  if (failing) {
    events.push({ kind: 'checks-failed', text: `Checks failed on ${url}: ${activity.failedChecks.join(', ')}.` });
  }
  const upTo = timeOf(cursor.notesUpTo);
  const timed = activity.notes.map((note) => ({ note, at: timeOf(note.at) })).filter(({ at }) => Number.isFinite(at));
  const fresh = timed.filter(({ note, at }) => at > upTo || (at === upTo && !cursor.notesAtNewest.includes(note.id)));
  events.push(...fresh.flatMap(({ note }) => noteEvents(note)));
  const newest = Math.max(upTo, ...timed.map(({ at }) => at));
  const idsAtNewest = timed.filter(({ at }) => at === newest).map(({ note }) => note.id);
  return {
    events,
    cursor: {
      notesUpTo: newest === upTo ? cursor.notesUpTo : new Date(newest).toISOString(),
      notesAtNewest: newest === upTo ? [...new Set([...cursor.notesAtNewest, ...idsAtNewest])] : idsAtNewest,
      reportedFailedChecksOf: failing ? activity.headSha : cursor.reportedFailedChecksOf,
      reportedState: activity.state,
      updatedAt: activity.updatedAt,
    },
  };
}
