import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import { RateLimitError } from '../shared/errors.ts';
import { createGithubCodeHost } from './github.ts';

const fixture = (name: string): string => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

const recordedGh = async (args: string[]): Promise<string> => {
  if (args[0] === 'search') {
    return fixture('gh-search-prs.json');
  }
  const number = args[2]?.split('/').at(-1) ?? '';
  return fixture(args[4] === 'state' ? `gh-pr-state-${number}.json` : `gh-pr-view-${number}.json`);
};

describe('github code host', () => {
  it('finds the open pull requests whose first tracker link is an issue of the item', async () => {
    // given
    const codeHost = createGithubCodeHost(recordedGh);
    const repositories = [{ name: 'acme-web', remoteUrl: 'git@github.com:acme/acme-web.git' }];
    const issues = [{ externalId: 'ACME-12', url: 'https://tracker.example/acme/issue/1200' }];

    // when
    const pullRequests = await codeHost.openPullRequestsLinking(repositories, issues);

    // then
    expect(pullRequests).toEqual([
      {
        repository: 'acme-web',
        number: 41,
        url: 'https://github.com/acme/acme-web/pull/41',
        title: 'Show the site in the report header',
        branch: 'feat/site-header',
        baseBranch: 'main',
        updatedAt: '2026-11-01T10:00:00Z',
        linkedIssue: 'ACME-12',
      },
    ]);
  });

  it('names the pull requests that are merged or closed', async () => {
    // given
    const codeHost = createGithubCodeHost(recordedGh);
    const urls = ['https://github.com/acme/acme-web/pull/41', 'https://github.com/acme/acme-web/pull/42'];

    // when
    const closed = await codeHost.closedPullRequests(urls);

    // then
    expect(closed).toEqual(['https://github.com/acme/acme-web/pull/41']);
  });

  it('lists the open pull requests of many branches with one call per repository, and waits out a rate limit', async () => {
    // given
    const calls: string[][] = [];
    const listing = JSON.stringify([
      {
        url: 'https://github.com/acme/acme-web/pull/41',
        title: 'Fill the role list',
        isDraft: true,
        headRefName: 'feat/a',
        headRefOid: 'abc',
        updatedAt: '2026-11-01T10:00:00Z',
        reviewDecision: 'APPROVED',
        mergeable: 'CONFLICTING',
        statusCheckRollup: [{ name: 'lint', conclusion: 'FAILURE' }],
      },
      {
        url: 'https://github.com/acme/acme-web/pull/43',
        headRefName: 'feat/other',
        headRefOid: 'def',
        updatedAt: '2026-11-01T10:00:00Z',
        statusCheckRollup: [],
      },
    ]);
    const codeHost = createGithubCodeHost(async (args) => {
      calls.push(args);
      if (args[0] === 'api') {
        return JSON.stringify({ resources: { graphql: { remaining: 0, reset: 1_794_830_400 }, core: { remaining: 4000, reset: 1_794_830_000 } } });
      }
      if (args.includes('acme/acme-api')) {
        throw new Error('gh pr list failed: GraphQL: API rate limit exceeded for user ID 1.');
      }
      return listing;
    });
    const web = { name: 'acme-web', remoteUrl: 'git@github.com:acme/acme-web.git' };
    const api = { name: 'acme-api', remoteUrl: 'git@github.com:acme/acme-api.git' };

    // when
    const open = await codeHost.openPullRequestsOfBranches([web], ['feat/a', 'feat/b', 'feat/c']);
    const limited = await codeHost.openPullRequestsOfBranches([web, api], ['feat/a']).catch((error: unknown) => error);

    // then
    expect(open).toEqual([
      {
        url: 'https://github.com/acme/acme-web/pull/41',
        title: 'Fill the role list',
        draft: true,
        branch: 'feat/a',
        headSha: 'abc',
        failedChecks: ['lint'],
        reviewDecision: 'approved',
        mergeable: 'conflicting',
        updatedAt: '2026-11-01T10:00:00Z',
      },
    ]);
    expect(calls.filter((args) => args[0] === 'pr')).toHaveLength(3);
    expect(limited).toBeInstanceOf(RateLimitError);
    expect(limited instanceof RateLimitError ? limited.resetAt : '').toBe('2026-11-16T12:00:00.000Z');
  });
});
