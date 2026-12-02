import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import { executorFor } from '../executors/index.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { ItemWorktrees } from './item-worktrees.ts';

const NOW = new Date('2026-11-16T10:00:00Z');
const NINE_DAYS_AGO = '2026-11-07T10:00:00.000Z';

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Devyard Test', '-c', 'user.email=devyard@example.com', ...args], { cwd, encoding: 'utf8' }).trim();

const stores: Store[] = [];

afterEach(async () => {
  for (const store of stores.splice(0)) {
    await store.close();
  }
});

function originWithOneCommit(dir: string): string {
  const source = join(dir, 'source');
  mkdirSync(source);
  git(source, 'init', '--quiet', '--initial-branch', 'main');
  writeFileSync(join(source, 'README.md'), 'hello\n');
  git(source, 'add', '.');
  git(source, 'commit', '--quiet', '-m', 'first');
  const origin = join(dir, 'app.git');
  git(dir, 'clone', '--bare', '--quiet', source, origin);
  return origin;
}

async function teamWithWorktrees(removeWorktreeAfterDays: number) {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-worktrees-'));
  const repositories = [{ name: 'app', cloneUrl: originWithOneCommit(dir), defaultBranch: 'main', copyFiles: [], copyFrom: '' }];
  const team: Team = {
    ...TEST_TEAM,
    settings: {
      ...TEST_TEAM.settings,
      repositories,
      executor: { kind: 'git-worktree', root: join(dir, 'root') },
      limits: { ...TEST_TEAM.settings.limits, removeWorktreeAfterDays },
    },
  };
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  await store.tenancy.upsertTeam(team);
  const executor = executorFor(team.settings.executor, repositories);
  const worktrees = new ItemWorktrees({ store, executorFor: () => executor, runsDir: join(dir, 'runs'), now: () => NOW, publish: () => undefined });
  const archivedItem = async (key: string, branch: string): Promise<Item> => {
    const worktreeDir = await executor.ensure({
      organizationSlug: 'acme',
      teamSlug: 'web',
      itemKey: key,
      branch,
      repositories: ['app'],
      repositoryBranches: {},
    });
    git(join(worktreeDir, 'repos', 'app'), 'commit', '--quiet', '--allow-empty', '-m', `work of ${key}`);
    return store.work.createItem(
      newTestItem(key, {
        branch,
        repositories: ['app'],
        worktreeDir,
        archived: { kind: 'settled', at: NINE_DAYS_AGO, note: '', phase: 'code-review' },
      }),
    );
  };
  return { team, store, worktrees, archivedItem };
}

describe('item worktrees', () => {
  it('removes the clean worktree of an item archived long enough ago, keeps a dirty one, and a restore makes it again', async () => {
    // given
    const { team, store, worktrees, archivedItem } = await teamWithWorktrees(7);
    const clean = await archivedItem('ACME-1', 'feat/clean');
    const dirty = await archivedItem('ACME-2', 'feat/dirty');
    writeFileSync(join(dirty.worktreeDir, 'repos', 'app', 'notes.md'), 'not committed\n');

    // when
    const problems = await worktrees.removeExpired();
    const removed = await store.work.item(clean.id);
    const folderAfterRemoval = existsSync(clean.worktreeDir);
    const restored = removed ? await worktrees.restore(team, { ...removed, archived: null }) : undefined;

    // then
    const kept = await store.work.item(dirty.id);
    expect(problems).toEqual(['ACME-2: app has uncommitted changes']);
    expect(removed?.worktreeDir).toBe('');
    expect(folderAfterRemoval).toBe(false);
    expect(existsSync(clean.worktreeDir)).toBe(true);
    expect(git(join(clean.worktreeDir, 'repos', 'app'), 'log', '-1', '--format=%s')).toBe('work of ACME-1');
    expect(restored?.worktreeDir).toBe(clean.worktreeDir);
    expect(kept?.worktreeDir).toBe(dirty.worktreeDir);
    expect(kept?.worktreeKeptBecause).toBe('app has uncommitted changes');
    expect(existsSync(join(dirty.worktreeDir, 'repos', 'app', 'notes.md'))).toBe(true);
  });

  it('removes nothing when the team turned the removal off', async () => {
    // given
    const { store, worktrees, archivedItem } = await teamWithWorktrees(0);
    const item = await archivedItem('ACME-3', 'feat/kept');

    // when
    await worktrees.removeExpired();

    // then
    expect((await store.work.item(item.id))?.worktreeDir).toBe(item.worktreeDir);
    expect(existsSync(item.worktreeDir)).toBe(true);
  });
});
