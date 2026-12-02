import type { PullRequestState } from './triggers.ts';

export const REVIEW_DECISIONS = ['approved', 'changes-requested', 'review-required', ''] as const;

export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const MERGEABLE_STATES = ['mergeable', 'conflicting', 'unknown'] as const;

export type Mergeable = (typeof MERGEABLE_STATES)[number];

export interface PullRequestFacts {
  url: string;
  title: string;
  draft: boolean;
  state: PullRequestState;
  headSha: string;
  failedChecks: string[];
  reviewDecision: ReviewDecision;
  mergeable: Mergeable;
  updatedAt: string;
  observedAt: string;
}

export const PULL_REQUEST_STATUSES = [
  'checks-failed',
  'changes-requested',
  'conflict',
  'draft',
  'review-pending',
  'approved',
  'merged',
  'closed',
] as const;

export type PullRequestStatus = (typeof PULL_REQUEST_STATUSES)[number];

export function pullRequestStatusOf(facts: PullRequestFacts): PullRequestStatus {
  if (facts.state !== 'open') {
    return facts.state;
  }
  if (facts.failedChecks.length > 0) {
    return 'checks-failed';
  }
  if (facts.reviewDecision === 'changes-requested') {
    return 'changes-requested';
  }
  if (facts.mergeable === 'conflicting') {
    return 'conflict';
  }
  if (facts.draft) {
    return 'draft';
  }
  return facts.reviewDecision === 'approved' ? 'approved' : 'review-pending';
}

export function itemPullRequestStatus(facts: PullRequestFacts[]): PullRequestStatus | null {
  const ranks = facts.map((pullRequest) => PULL_REQUEST_STATUSES.indexOf(pullRequestStatusOf(pullRequest)));
  const mostUrgent = Math.min(...ranks);
  return PULL_REQUEST_STATUSES[mostUrgent] ?? null;
}

export function sameFacts(first: PullRequestFacts[], second: PullRequestFacts[]): boolean {
  const withoutTimes = (facts: PullRequestFacts[]): string =>
    JSON.stringify(
      facts
        .map(({ url, title, draft, state, headSha, failedChecks, reviewDecision, mergeable, updatedAt }) => [
          url,
          title,
          draft,
          state,
          headSha,
          failedChecks,
          reviewDecision,
          mergeable,
          updatedAt,
        ])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
    );
  return withoutTimes(first) === withoutTimes(second);
}
