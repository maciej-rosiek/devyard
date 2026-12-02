import { describe, expect, it } from 'vite-plus/test';
import type { PullRequestStatusView } from '@devyard/server/api/contract.ts';
import { pullRequestChipLabeler, pullRequestSummary } from './pull-request-text.ts';

function pullRequestOf(repository: string, number: number, state: PullRequestStatusView['state']): PullRequestStatusView {
  return {
    url: `https://github.com/acme/${repository}/pull/${number}`,
    repository,
    number,
    title: `Change ${number}`,
    state,
    status: state === 'open' ? 'review-pending' : state,
    failedChecks: [],
    reviewDecision: 'review-required',
    observedAt: '2026-11-13T10:00:00Z',
  };
}

describe('pull request text', () => {
  it('sums up the pull requests and labels each one by its short repository', () => {
    // given
    const pullRequests = [
      pullRequestOf('acme-web', 12, 'open'),
      pullRequestOf('acme-reporting-service', 4, 'open'),
      pullRequestOf('acme-web', 9, 'merged'),
    ];

    // when
    const summary = pullRequestSummary(pullRequests);
    const labels = pullRequests.map(pullRequestChipLabeler(['acme-web'], pullRequests));
    const singleRepositoryLabel = pullRequestChipLabeler(
      ['acme-web'],
      [pullRequestOf('acme-web', 12, 'open')],
    )(pullRequestOf('acme-web', 12, 'open'));

    // then
    expect(summary).toBe('2 open, 1 merged');
    expect(labels).toEqual(['web#12', 'reporting-s…#4', 'web#9']);
    expect(singleRepositoryLabel).toBe('#12');
  });
});
