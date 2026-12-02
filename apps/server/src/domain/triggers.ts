export const TRIGGER_KINDS = ['schedule', 'webhook', 'pull-request'] as const;

export type TriggerKind = (typeof TRIGGER_KINDS)[number];

export const PULL_REQUEST_EVENTS = ['checks-failed', 'changes-requested', 'review-comment', 'merged', 'closed'] as const;

export type PullRequestEventKind = (typeof PULL_REQUEST_EVENTS)[number];

export const TRIGGER_CREATOR_PREFIX = 'trigger:';

export const PULL_REQUEST_STATES = ['open', 'merged', 'closed'] as const;

export type PullRequestState = (typeof PULL_REQUEST_STATES)[number];

export interface PullRequestCursor {
  notesUpTo: string;
  notesAtNewest: string[];
  reportedFailedChecksOf: string;
  reportedState: PullRequestState;
  updatedAt: string;
}

export interface WatchedItem {
  handledBefore: string;
  pullRequests: Record<string, PullRequestCursor>;
}

export interface TriggerState {
  lastFiredAt: string | null;
  lastPolledAt: string | null;
  lastEventAt: string | null;
  problem: string;
  failedPolls: number;
  nextPollAt: string | null;
  dedupe: Record<string, string>;
  watched: Record<string, WatchedItem>;
}

export const EMPTY_TRIGGER_STATE: TriggerState = {
  lastFiredAt: null,
  lastPolledAt: null,
  lastEventAt: null,
  problem: '',
  failedPolls: 0,
  nextPollAt: null,
  dedupe: {},
  watched: {},
};

export interface Trigger {
  id: string;
  teamId: string;
  kind: TriggerKind;
  name: string;
  workflow: string;
  enabled: boolean;
  config: Record<string, unknown>;
  state: TriggerState;
}

export type SeededTrigger = Omit<Trigger, 'state'>;

export function triggerIdOfCreator(createdBy: string): string | undefined {
  return createdBy.startsWith(TRIGGER_CREATOR_PREFIX) ? createdBy.slice(TRIGGER_CREATOR_PREFIX.length) : undefined;
}
