import { mkdirSync, rmSync } from 'node:fs';
import type { EnvironmentRequest, Executor, Release, ReleaseOptions } from '../ports/runtime.ts';
import { worktreeFingerprint } from './git/fingerprint.ts';
import { assertInside, itemDirOf } from './item-dir.ts';

export function directoryExecutor(root: string): Executor {
  return {
    kind: 'directory',
    repositoryRoot: null,
    ensure: async (request: EnvironmentRequest) => {
      const worktreeDir = itemDirOf(root, request);
      mkdirSync(worktreeDir, { recursive: true });
      return worktreeDir;
    },
    fingerprint: worktreeFingerprint,
    release: async (worktreeDir: string, { force }: ReleaseOptions): Promise<Release> => {
      assertInside(root, worktreeDir);
      if (!force) {
        return { removed: false, reason: 'the folder of a directory executor is not in git, so only a person can remove it' };
      }
      rmSync(worktreeDir, { recursive: true, force: true });
      return { removed: true };
    },
  };
}
