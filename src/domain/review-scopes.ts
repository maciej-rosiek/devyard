export interface DiffRange {
  repository: string;
  baseBranch: string;
  headSha: string;
}

export const DEFAULT_BRANCH = '';

export const WORKTREE_HEAD = '';

export const SYNC_STATES = ['same', 'ahead', 'behind', 'diverged', 'missing'] as const;

export type SyncState = (typeof SYNC_STATES)[number];

export interface CheckoutSync {
  state: SyncState;
  ahead: number;
  behind: number;
  uncommitted: boolean;
}

export const REVIEW_SCOPE_KINDS = ['all', 'pull-request', 'unpublished'] as const;

export type ReviewScopeKind = (typeof REVIEW_SCOPE_KINDS)[number];

export const ALL_CHANGES = 'all';

export const UNPUBLISHED = 'unpublished';

export interface ReviewScope {
  id: string;
  kind: ReviewScopeKind;
  label: string;
  title: string;
  url: string;
  draft: boolean;
  ranges: DiffRange[];
  sync: CheckoutSync | null;
}
