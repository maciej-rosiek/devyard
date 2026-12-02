import type { PullRequestStatusView } from '@devyard/server/api/contract.ts';
import type { PullRequestStatus } from '@devyard/server/domain/pull-requests.ts';

export type PullRequestState = PullRequestStatusView['state'];

export const PULL_REQUEST_STATES: PullRequestState[] = ['open', 'draft', 'merged', 'closed'];

export const PULL_REQUEST_STATE_TITLES: Record<PullRequestState, string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
};

export const PULL_REQUEST_STATUS_TITLES: Record<PullRequestStatus, string> = {
  'checks-failed': 'Checks failing',
  'changes-requested': 'Changes requested',
  conflict: 'Merge conflict',
  draft: 'Draft',
  'review-pending': 'Review pending',
  approved: 'Approved',
  merged: 'Merged',
  closed: 'Closed',
};

const SHORT_REPOSITORY_LENGTH = 12;

export function pullRequestSummary(pullRequests: PullRequestStatusView[]): string {
  return PULL_REQUEST_STATES.map((state) => ({ state, count: pullRequests.filter((pullRequest) => pullRequest.state === state).length }))
    .filter(({ count }) => count > 0)
    .map(({ state, count }) => `${count} ${state}`)
    .join(', ');
}

export function pullRequestStatusText(pullRequest: PullRequestStatusView): string {
  const state = PULL_REQUEST_STATE_TITLES[pullRequest.state];
  const status = PULL_REQUEST_STATUS_TITLES[pullRequest.status];
  const words = state === status ? state : `${state}, ${status.toLowerCase()}`;
  return pullRequest.failedChecks.length > 0 ? `${words}: ${pullRequest.failedChecks.join(', ')}` : words;
}

export function fullPullRequestLabel(pullRequest: PullRequestStatusView): string {
  return `${pullRequest.repository}#${pullRequest.number}`;
}

function sharedPrefix(names: string[]): string {
  const [first = '', ...rest] = names;
  const common = rest.reduce((prefix, name) => {
    let length = 0;
    while (length < prefix.length && prefix[length] === name[length]) length += 1;
    return prefix.slice(0, length);
  }, first);
  const cut = Math.max(common.lastIndexOf('-'), common.lastIndexOf('_'), common.lastIndexOf('.'));
  return common.slice(0, cut + 1);
}

function shortened(name: string): string {
  return name.length > SHORT_REPOSITORY_LENGTH ? `${name.slice(0, SHORT_REPOSITORY_LENGTH - 1)}…` : name;
}

export function pullRequestChipLabeler(
  repositories: string[],
  pullRequests: PullRequestStatusView[],
): (pullRequest: PullRequestStatusView) => string {
  const names = [...new Set([...repositories, ...pullRequests.map((pullRequest) => pullRequest.repository)])];
  if (names.length <= 1) {
    return (pullRequest) => `#${pullRequest.number}`;
  }
  const prefix = sharedPrefix(names);
  const strip = names.every((name) => name.length > prefix.length) ? prefix : '';
  return (pullRequest) => `${shortened(pullRequest.repository.slice(strip.length))}#${pullRequest.number}`;
}
