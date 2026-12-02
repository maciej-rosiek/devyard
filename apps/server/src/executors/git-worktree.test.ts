import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { changesOf, repositoryFileOf } from './git/changes.ts';
import { executorFor } from './registry.ts';

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Devyard Test', '-c', 'user.email=devyard@example.com', ...args], { cwd, encoding: 'utf8' }).trim();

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

describe('git-worktree executor', () => {
  it('makes a worktree of each repository on the item branch from the default branch', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-executor-'));
    const executor = executorFor({ kind: 'git-worktree', root: join(dir, 'root') }, [
      { name: 'app', cloneUrl: originWithOneCommit(dir), defaultBranch: 'main', copyFiles: [], copyFrom: '' },
    ]);
    const request = {
      organizationSlug: 'acme',
      teamSlug: 'web',
      itemKey: 'ACME-1',
      branch: 'feat/dark-mode',
      repositories: ['app'],
      repositoryBranches: {},
    };

    // when
    const worktreeDir = await executor.ensure(request);
    const again = await executor.ensure(request);
    writeFileSync(join(worktreeDir, 'repos', 'app', 'theme.ts'), 'export const dark = true;\n');

    // then
    const checkout = join(worktreeDir, 'repos', 'app');
    expect(again).toBe(worktreeDir);
    expect(git(checkout, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feat/dark-mode');
    expect(existsSync(join(dir, 'root', '.cache', 'app.git'))).toBe(true);
    expect(await changesOf(worktreeDir, ['app'])).toEqual([
      { repository: 'app', base: git(checkout, 'rev-parse', 'origin/main'), files: [{ path: 'theme.ts', status: '?', added: 1, removed: 0 }] },
    ]);
  });

  it('gives the changes of a repository that an agent attached to the worktree, also when the item does not name it', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-executor-'));
    const executor = executorFor({ kind: 'git-worktree', root: join(dir, 'root') }, [
      { name: 'app', cloneUrl: originWithOneCommit(dir), defaultBranch: 'main', copyFiles: [], copyFrom: '' },
    ]);
    const worktreeDir = await executor.ensure({
      organizationSlug: 'acme',
      teamSlug: 'web',
      itemKey: 'ACME-2',
      branch: 'feat/attached',
      repositories: ['app'],
      repositoryBranches: {},
    });
    writeFileSync(join(worktreeDir, 'repos', 'app', 'theme.ts'), 'export const dark = true;\n');

    // when
    const changes = await changesOf(worktreeDir, []);

    // then
    expect(changes.map(({ repository, files }) => ({ repository, files: files.map(({ path }) => path) }))).toEqual([
      { repository: 'app', files: ['theme.ts'] },
    ]);
  });

  it('gives the tracked and the new files of a checkout, but never an ignored file or one outside', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-executor-'));
    const executor = executorFor({ kind: 'git-worktree', root: join(dir, 'root') }, [
      { name: 'app', cloneUrl: originWithOneCommit(dir), defaultBranch: 'main', copyFiles: [], copyFrom: '' },
    ]);
    const worktreeDir = await executor.ensure({
      organizationSlug: 'acme',
      teamSlug: 'web',
      itemKey: 'ACME-2',
      branch: 'feat/links',
      repositories: ['app'],
      repositoryBranches: {},
    });
    const checkout = join(worktreeDir, 'repos', 'app');
    writeFileSync(join(checkout, 'theme.ts'), 'export const dark = true;\n');
    writeFileSync(join(checkout, '.gitignore'), '.env\n');
    writeFileSync(join(checkout, '.env'), 'TOKEN=secret\n');

    // when
    const paths = ['repos/app/README.md', 'repos/app/theme.ts', 'repos/app/.env', 'repos/app/../../../../app.git/HEAD'];
    const files = await Promise.all(paths.map((path) => repositoryFileOf(worktreeDir, ['app'], path)));

    // then
    expect(files.map((file) => file?.split('/').at(-1))).toEqual(['README.md', 'theme.ts', undefined, undefined]);
  });

  it('copies the listed ignored files of a checkout into a new worktree, but never over a file of the worktree', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-executor-'));
    const cloneUrl = originWithOneCommit(dir);
    const checkout = join(dir, 'source');
    mkdirSync(join(checkout, 'config'));
    writeFileSync(join(checkout, '.env'), 'API_URL=http://localhost:3000\n');
    writeFileSync(join(checkout, 'config', 'local.json'), '{"port":3000}\n');
    writeFileSync(join(checkout, 'README.md'), 'changed in the checkout\n');
    const executor = executorFor({ kind: 'git-worktree', root: join(dir, 'root') }, [
      { name: 'app', cloneUrl, defaultBranch: 'main', copyFiles: ['.env', 'config/local.json', 'README.md', 'missing.pem'], copyFrom: checkout },
    ]);

    // when
    const worktreeDir = await executor.ensure({
      organizationSlug: 'acme',
      teamSlug: 'web',
      itemKey: 'ACME-2',
      branch: 'feat/local-config',
      repositories: ['app'],
      repositoryBranches: {},
    });

    // then
    const app = join(worktreeDir, 'repos', 'app');
    expect(readFileSync(join(app, '.env'), 'utf8')).toBe('API_URL=http://localhost:3000\n');
    expect(readFileSync(join(app, 'config', 'local.json'), 'utf8')).toBe('{"port":3000}\n');
    expect(readFileSync(join(app, 'README.md'), 'utf8')).toBe('hello\n');
    expect(existsSync(join(app, 'missing.pem'))).toBe(false);
  });
});
