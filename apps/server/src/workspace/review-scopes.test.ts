import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { PullRequestFacts } from '../domain/pull-requests.ts';
import type { Item, OpenPullRequest } from '../domain/work.ts';
import { changesOf } from '../executors/index.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { ReviewScopes } from './review-scopes.ts';

const stores: Store[] = [];

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

function git(dir: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=Devyard', '-c', 'user.email=devyard@example.invalid', ...args], { cwd: dir, encoding: 'utf8' }).trim();
}

function commitFile(dir: string, file: string, message: string): string {
  writeFileSync(join(dir, file), `${message}\n`);
  git(dir, 'add', file);
  git(dir, 'commit', '--quiet', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
}

function pullRequest(number: number, branch: string, baseBranch: string): OpenPullRequest {
  return {
    repository: 'acme-web',
    number,
    url: `https://github.com/acme/acme-web/pull/${number}`,
    title: `Part ${number}`,
    branch,
    baseBranch,
    updatedAt: '',
    linkedIssue: '',
  };
}

function facts(number: number, headSha: string): PullRequestFacts {
  return {
    url: `https://github.com/acme/acme-web/pull/${number}`,
    title: `Part ${number}`,
    draft: false,
    state: 'open',
    headSha,
    failedChecks: [],
    reviewDecision: '',
    mergeable: 'unknown',
    updatedAt: '',
    observedAt: '',
  };
}

interface Stack {
  item: Item;
  origin: string;
  checkout: string;
  heads: { first: string; second: string };
}

async function stackedItem(): Promise<Stack> {
  const root = mkdtempSync(join(tmpdir(), 'devyard-scopes-'));
  const origin = join(root, 'origin.git');
  const seed = join(root, 'seed');
  git(root, 'init', '--quiet', '--bare', '--initial-branch', 'main', origin);
  git(root, 'clone', '--quiet', origin, seed);
  commitFile(seed, 'README.md', 'Start');
  git(seed, 'push', '--quiet', 'origin', 'main');
  git(seed, 'checkout', '--quiet', '-b', 'feat-a');
  const first = commitFile(seed, 'a.ts', 'Part one');
  git(seed, 'checkout', '--quiet', '-b', 'feat-b');
  const second = commitFile(seed, 'b.ts', 'Part two');
  git(seed, 'push', '--quiet', 'origin', 'feat-a', 'feat-b');
  const worktree = join(root, 'item');
  const checkout = join(worktree, 'repos', 'acme-web');
  mkdirSync(join(worktree, 'repos'), { recursive: true });
  git(root, 'clone', '--quiet', '--branch', 'feat-b', origin, checkout);
  writeFileSync(join(checkout, 'c.ts'), 'Work in progress\n');
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  const created = await store.work.createItem(newTestItem('ACME-9', { worktreeDir: worktree, repositories: ['acme-web'], branch: 'feat-b' }));
  const takeOver = { ...created.takeOver, checked: true, pullRequests: [pullRequest(1, 'feat-a', 'main'), pullRequest(2, 'feat-b', 'feat-a')] };
  return { item: { ...created, takeOver, pullRequestFacts: [facts(1, first), facts(2, second)] }, origin, checkout, heads: { first, second } };
}

const pathsOf = async (item: Item, ranges: Parameters<typeof changesOf>[2]) =>
  (await changesOf(item.worktreeDir, item.repositories, ranges)).flatMap((checkout) => checkout.files.map((file) => file.path));

describe('the reviews of an item', () => {
  it('gives each pull request of a stack its own review with only its own changes', async () => {
    // given
    const { item } = await stackedItem();

    // when
    const scopes = await new ReviewScopes().scopesOf(TEST_TEAM, item);

    // then
    expect(scopes.map((scope) => [scope.id, scope.label, scope.sync?.state ?? null])).toEqual([
      ['pr-acme-web-1', 'acme-web#1', null],
      ['pr-acme-web-2', 'acme-web#2', 'same'],
      ['all', 'All changes', null],
    ]);
    expect(await pathsOf(item, scopes[0]?.ranges ?? [])).toEqual(['a.ts']);
    expect(await pathsOf(item, scopes[1]?.ranges ?? [])).toEqual(['b.ts', 'c.ts']);
    expect(await pathsOf(item, scopes[2]?.ranges ?? [])).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });

  it('shows a pull request that got a commit from outside as ahead of the worktree, and syncs the worktree on request', async () => {
    // given
    const { item, origin, checkout } = await stackedItem();
    const outside = join(origin, '..', 'outside');
    git(join(origin, '..'), 'clone', '--quiet', '--branch', 'feat-b', origin, outside);
    const pushed = commitFile(outside, 'd.ts', 'Review fix');
    git(outside, 'push', '--quiet', 'origin', 'feat-b');
    const moved = { ...item, pullRequestFacts: [item.pullRequestFacts[0] ?? facts(1, ''), facts(2, pushed)] };
    const scopes = new ReviewScopes();

    // when
    const before = (await scopes.scopeOf(TEST_TEAM, moved, 'pr-acme-web-2')).sync;
    const message = await scopes.sync(TEST_TEAM, moved, 'pr-acme-web-2');
    const after = (await scopes.scopeOf(TEST_TEAM, moved, 'pr-acme-web-2')).sync;

    // then
    expect(before).toEqual({ state: 'behind', ahead: 0, behind: 1, uncommitted: false });
    expect(message).toBe('The worktree has the 1 new commits of acme-web#2 now.');
    expect(existsSync(join(checkout, 'd.ts'))).toBe(true);
    expect(after?.state).toBe('same');
  });
});
