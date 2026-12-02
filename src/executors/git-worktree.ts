import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Repository } from '../domain/tenancy.ts';
import type { EnvironmentRequest, Executor, Release, ReleaseOptions } from '../ports/runtime.ts';
import { repositoryDir } from './git/checkouts.ts';
import { copyIgnoredFiles } from './git/copy-files.ts';
import { run, succeeds } from '../shared/command.ts';
import { worktreeFingerprint } from './git/fingerprint.ts';
import { unsavedWorkOf } from './git/unsaved-work.ts';
import { assertInside, itemDirOf, assertFolderName } from './item-dir.ts';
import { KeyedQueue } from './keyed-queue.ts';

const CACHE_FOLDER = '.cache';

export function gitWorktreeExecutor(root: string, teamRepositories: Repository[]): Executor {
  const queue = new KeyedQueue();
  const cacheOf = (name: string): string => join(root, CACHE_FOLDER, `${assertFolderName(name, 'repository')}.git`);

  const repositoryNamed = (name: string): Repository => {
    const repository = teamRepositories.find((candidate) => candidate.name === name);
    if (!repository) {
      throw new Error(`the team has no repository '${name}'. It has: ${teamRepositories.map((known) => known.name).join(', ')}`);
    }
    return repository;
  };

  const checkOut = (repository: Repository, target: string, branch: string): Promise<void> => {
    const cache = cacheOf(repository.name);
    return queue.run(cache, async () => {
      await refreshCache(repository, cache);
      const has = (ref: string): Promise<boolean> => succeeds('git', ['rev-parse', '--verify', '--quiet', ref], cache);
      mkdirSync(dirname(target), { recursive: true });
      if (await has(`refs/heads/${branch}`)) {
        await run('git', ['-C', cache, 'worktree', 'add', target, branch]);
      } else if (await has(`refs/remotes/origin/${branch}`)) {
        await run('git', ['-C', cache, 'worktree', 'add', '--track', '-b', branch, target, `origin/${branch}`]);
      } else {
        await run('git', ['-C', cache, 'worktree', 'add', '--no-track', '-b', branch, target, `origin/${repository.defaultBranch}`]);
      }
    });
  };

  const keepReasonOf = async (name: string, target: string): Promise<string | undefined> => {
    if (!existsSync(cacheOf(name))) {
      return `the bare clone of ${name} is missing, so Devyard cannot remove its checkout safely`;
    }
    return unsavedWorkOf(target, name);
  };

  const removeCheckout = (name: string, target: string, force: boolean): Promise<void> => {
    const cache = cacheOf(name);
    return queue.run(cache, async () => {
      if (existsSync(cache)) {
        await run('git', ['-C', cache, 'worktree', 'remove', ...(force ? ['--force'] : []), target]);
      } else if (force) {
        rmSync(target, { recursive: true, force: true });
      }
    });
  };

  return {
    kind: 'git-worktree',
    repositoryRoot: null,
    ensure: async (request: EnvironmentRequest) => {
      const itemDir = itemDirOf(root, request);
      mkdirSync(itemDir, { recursive: true });
      for (const name of request.repositories) {
        const target = repositoryDir(itemDir, name);
        if (!existsSync(join(target, '.git'))) {
          const repository = repositoryNamed(name);
          await checkOut(repository, target, request.repositoryBranches[name] ?? request.branch);
          copyIgnoredFiles(repository, target);
        }
      }
      return itemDir;
    },
    fingerprint: worktreeFingerprint,
    release: async (worktreeDir: string, { force }: ReleaseOptions): Promise<Release> => {
      assertInside(root, worktreeDir);
      const reposDir = join(worktreeDir, 'repos');
      const names = existsSync(reposDir) ? readdirSync(reposDir) : [];
      for (const name of force ? [] : names) {
        const reason = await keepReasonOf(name, join(reposDir, name));
        if (reason !== undefined) {
          return { removed: false, reason };
        }
      }
      for (const name of names) {
        await removeCheckout(name, join(reposDir, name), force);
      }
      rmSync(worktreeDir, { recursive: true, force: true });
      return { removed: true };
    },
  };
}

async function refreshCache(repository: Repository, cache: string): Promise<void> {
  if (!existsSync(cache)) {
    mkdirSync(dirname(cache), { recursive: true });
    await run('git', ['clone', '--bare', '--quiet', repository.cloneUrl, cache]);
    await run('git', ['-C', cache, 'config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*']);
  }
  await run('git', ['-C', cache, 'fetch', '--quiet', '--prune', 'origin']);
  await run('git', ['-C', cache, 'symbolic-ref', 'refs/remotes/origin/HEAD', `refs/remotes/origin/${repository.defaultBranch}`]);
}
