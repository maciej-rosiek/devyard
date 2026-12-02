import { describe, expect, it } from 'vite-plus/test';
import type { OpenPullRequest } from '../domain/work.ts';
import { planTakeOver, topBranches } from './pull-request-stacks.ts';

function pullRequest(repository: string, number: number, branch: string, baseBranch: string, linkedIssue: string): OpenPullRequest {
  return {
    repository,
    number,
    url: `https://github.com/acme/${repository}/pull/${number}`,
    title: branch,
    branch,
    baseBranch,
    updatedAt: '',
    linkedIssue,
  };
}

describe('pull request stacks', () => {
  it('gives each stack that does not fit the worktree to the covered issue its top pull request links', () => {
    // given
    const details = pullRequest('acme-web', 10, 'feat/details', 'main', 'ACME-2');
    const list = pullRequest('acme-web', 11, 'feat/list', 'feat/details', 'ACME-2');
    const export_ = pullRequest('acme-web', 20, 'feat/export', 'main', 'ACME-3');
    const api = pullRequest('acme-api', 5, 'feat/api', 'main', 'ACME-1');

    // when
    const plan = planTakeOver([details, list, export_, api], ['ACME-2', 'ACME-3']);

    // then
    expect(plan.own).toEqual({ pullRequests: [api], extras: [] });
    expect(plan.issues).toEqual([
      { externalId: 'ACME-2', share: { pullRequests: [details, list], extras: [] } },
      { externalId: 'ACME-3', share: { pullRequests: [export_], extras: [] } },
    ]);
    expect(topBranches([details, list, api])).toEqual({ 'acme-web': 'feat/list', 'acme-api': 'feat/api' });
  });

  it('keeps the first stack of a repository and makes each further one an extra item', () => {
    // given
    const first = pullRequest('acme-web', 10, 'feat/details', 'main', 'ACME-1');
    const second = pullRequest('acme-web', 20, 'feat/export', 'main', 'ACME-1');

    // when
    const plan = planTakeOver([second, first], []);

    // then
    expect(plan).toEqual({ own: { pullRequests: [first], extras: [[second]] }, issues: [] });
  });
});
