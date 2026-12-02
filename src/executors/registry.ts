import type { ExecutorSettings, Repository } from '../domain/tenancy.ts';
import type { Executor } from '../ports/runtime.ts';
import { directoryExecutor } from './directory.ts';
import { gitWorktreeExecutor } from './git-worktree.ts';
import { scriptExecutor } from './script.ts';

export function executorFor(settings: ExecutorSettings, repositories: Repository[]): Executor {
  switch (settings.kind) {
    case 'script':
      return scriptExecutor(settings.root, settings);
    case 'git-worktree':
      return gitWorktreeExecutor(settings.root, repositories);
    case 'directory':
      return directoryExecutor(settings.root);
  }
}
