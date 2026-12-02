import type { PullRequestFacts } from './pull-requests.ts';

export const INBOX_STATES = ['new', 'accepted', 'dismissed'] as const;

export type InboxState = (typeof INBOX_STATES)[number];

export interface IssueGroup {
  key: string;
  title: string;
  url: string;
  open: boolean;
  rank: number;
  owner?: IssueOwner;
}

export const ISSUE_OWNERS = ['you', 'other', 'none'] as const;

export type IssueOwner = (typeof ISSUE_OWNERS)[number];

export interface SourceComment {
  author: string;
  createdAt: string;
  body: string;
  url: string;
}

export const ASSIGN_TO_ME = 'me';

export const SOURCE_UPDATE_ANSWERS = ['apply', 'skip'] as const;

export type SourceUpdateAnswer = (typeof SOURCE_UPDATE_ANSWERS)[number];

export interface SourceUpdate {
  status: string;
  assignee: string;
  ask: boolean;
}

export type SourceUpdates = Record<string, SourceUpdate>;

export interface SourceWriteBack {
  title: boolean;
  description: boolean;
}

export const DEFAULT_WRITE_BACK: SourceWriteBack = { title: true, description: false };

export interface PendingSourceUpdate {
  moment: string;
  sourceName: string;
  status: string;
  assignee: string;
  proposedAt: string;
}

export interface Source {
  id: string;
  teamId: string;
  kind: string;
  name: string;
  config: Record<string, unknown>;
  updates: SourceUpdates;
  writeBack: SourceWriteBack;
}

export interface Watch {
  id: string;
  teamId: string;
  sourceId: string;
  name: string;
  filter: Record<string, unknown>;
  workflow: string;
  autoAccept: boolean;
  enabled: boolean;
  pollMinutes: number;
  lastPolledAt: string | null;
}

export interface PullRequestReport {
  url: string;
  title: string;
  comment: string;
}

export interface SourceReports {
  estimateHours: number | null;
  pullRequestUrls: string[];
}

export interface SourceRef {
  sourceId: string;
  externalId: string;
  url: string;
  writtenStatus?: string;
  reports?: SourceReports;
}

export interface InboxEntry {
  id: string;
  teamId: string;
  sourceId: string;
  watchId: string | null;
  externalId: string;
  url: string;
  title: string;
  body: string;
  comments: SourceComment[];
  sourceStatus: string;
  sourceUpdatedAt: string | null;
  properties: Record<string, unknown>;
  issueKey: string | null;
  parentId: string | null;
  group: IssueGroup | null;
  owner: IssueOwner | null;
  state: InboxState;
  itemId: string | null;
  seenAt: string;
  readAt: string | null;
  updatedAt: string;
}

const TRACKER_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

export function proposedItemKey({ issueKey, externalId }: Pick<InboxEntry, 'issueKey' | 'externalId'>): string | undefined {
  if (issueKey !== null && issueKey !== '') {
    return issueKey;
  }
  return TRACKER_KEY.test(externalId) ? externalId : undefined;
}

export function needsSourceRead({ readAt, sourceUpdatedAt }: Pick<InboxEntry, 'readAt' | 'sourceUpdatedAt'>): boolean {
  return readAt === null || (sourceUpdatedAt !== null && sourceUpdatedAt > readAt);
}

export const ARCHIVE_KINDS = ['settled', 'dropped'] as const;

export type ArchiveKind = (typeof ARCHIVE_KINDS)[number];

export interface Archived {
  kind: ArchiveKind;
  at: string;
  note: string;
  phase: string;
}

export interface DecisionCounts {
  open: number;
  answered: number;
  assumed: number;
}

export interface SplitChild {
  title: string;
  description: string;
  repositories: string[];
}

export interface ProposedSplit {
  children: SplitChild[];
  proposedAt: string;
}

export interface ItemSplit {
  children: string[];
  at: string;
}

export interface CoveredIssue {
  externalId: string;
  url: string;
  title: string;
}

export interface OpenPullRequest {
  repository: string;
  number: number;
  url: string;
  title: string;
  branch: string;
  baseBranch: string;
  updatedAt: string;
  linkedIssue: string;
}

export interface TakeOver {
  checked: boolean;
  checkedAt: string;
  rootRepository: string;
  pullRequests: OpenPullRequest[];
  sharesSourceOf: string | null;
}

export const NO_TAKE_OVER: TakeOver = { checked: false, checkedAt: '', rootRepository: '', pullRequests: [], sharesSourceOf: null };

export interface Item {
  id: string;
  key: string;
  teamId: string;
  workflow: string;
  phase: string;
  title: string;
  description: string;
  repositories: string[];
  branch: string;
  worktreeDir: string;
  worktreeKeptBecause: string;
  source: SourceRef | null;
  groupKey: string;
  coveredIssues: CoveredIssue[];
  takeOver: TakeOver;
  pullRequestFacts: PullRequestFacts[];
  counters: Record<string, number>;
  decisions: DecisionCounts;
  note: string;
  pendingAction: string | null;
  pendingSourceUpdate: PendingSourceUpdate | null;
  proposedSplit: ProposedSplit | null;
  splitInto: ItemSplit | null;
  splitFrom: string | null;
  lastSeenMessageId: string;
  archived: Archived | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const AUTHORS = ['person', 'devyard'] as const;

export type Author = (typeof AUTHORS)[number];

export const STEER_MODES = ['now', 'queue'] as const;

export type SteerMode = (typeof STEER_MODES)[number];

export const STEER_STATES = ['queued', 'delivered', 'cancelled', 'kept'] as const;

export type SteerState = (typeof STEER_STATES)[number];

export interface Steer {
  mode: SteerMode;
  state: SteerState;
}

export interface Message {
  id: string;
  itemId: string;
  author: Author;
  userId: string | null;
  body: string;
  steer: Steer | null;
  createdAt: string;
}

export interface ActionRequest {
  sourceUpdate?: SourceUpdateAnswer;
  text?: string;
  answers?: { questionId: string; option: string; note: string }[];
  attachments?: string[];
}
