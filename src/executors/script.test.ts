import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { executorFor } from './registry.ts';

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Devyard Test', '-c', 'user.email=devyard@example.com', ...args], { cwd, encoding: 'utf8' }).trim();

function script(file: string, body: string): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `#!/bin/sh\nset -e\n${body}\n`);
  chmodSync(file, 0o755);
}

describe('script executor', () => {
  it('makes the worktree of the branch with the team commands and adds the missing repositories to it', async () => {
    // given
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'devyard-script-')));
    script(
      join(root, 'bin', 'new'),
      'branch=$1; shift; git worktree add --quiet -b "$branch" "worktrees/$branch"; for name in "$@"; do mkdir -p "worktrees/$branch/repos/$name"; done',
    );
    script(join(root, 'bin', 'attach'), 'shift; for name in "$@"; do mkdir -p "repos/$name"; done');
    git(root, 'init', '--quiet', '--initial-branch', 'main');
    writeFileSync(join(root, '.gitignore'), 'worktrees/\n');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'first');
    const executor = executorFor(
      {
        kind: 'script',
        root,
        create: ['bin/new', '{branch}', '{repositories}'],
        attach: ['bin/attach', '{branch}', '{repositories}'],
        prepare: [],
        remove: [],
      },
      [],
    );
    const request = {
      organizationSlug: 'acme',
      teamSlug: 'platform',
      itemKey: 'PLAT-1',
      branch: 'dark-mode',
      repositories: ['app'],
      repositoryBranches: {},
    };

    // when
    const worktreeDir = await executor.ensure(request);
    const again = await executor.ensure({ ...request, repositories: ['app', 'api'] });

    // then
    expect(worktreeDir).toBe(join(root, 'worktrees', 'dark-mode'));
    expect(again).toBe(worktreeDir);
    expect(git(worktreeDir, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('dark-mode');
    expect(existsSync(join(worktreeDir, 'repos', 'app'))).toBe(true);
    expect(existsSync(join(worktreeDir, 'repos', 'api'))).toBe(true);
  });
});
