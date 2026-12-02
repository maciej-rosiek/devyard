import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ScriptCommands } from '../domain/tenancy.ts';
import { renderPrompt } from '../shared/prompt.ts';
import type { EnvironmentRequest, Executor, Release, ReleaseOptions } from '../ports/runtime.ts';
import { repositoryDir } from './git/checkouts.ts';
import { outputOf, run } from '../shared/command.ts';
import { worktreeFingerprint } from './git/fingerprint.ts';
import { unsavedWorkOf } from './git/unsaved-work.ts';
import { KeyedQueue } from './keyed-queue.ts';

const REPOSITORIES_ARGUMENT = '{repositories}';
const REPOSITORY_REFS_ARGUMENT = '{repositoryRefs}';

interface CommandValues {
  branch: string;
  repositories: string[];
  repositoryBranches: Record<string, string>;
  worktree: string;
}

export function scriptExecutor(root: string, commands: ScriptCommands): Executor {
  const queue = new KeyedQueue();

  const argumentsOf = (argument: string, values: CommandValues): string[] => {
    if (argument === REPOSITORIES_ARGUMENT) {
      return values.repositories;
    }
    if (argument === REPOSITORY_REFS_ARGUMENT) {
      return values.repositories.map((name) => {
        const branch = values.repositoryBranches[name];
        return branch === undefined ? name : `${name}:${branch}`;
      });
    }
    return [renderPrompt(argument, { branch: values.branch, worktree: values.worktree })];
  };

  const runCommand = async (command: string[], values: CommandValues, cwd: string): Promise<void> => {
    const [program, ...args] = command.flatMap((argument) => argumentsOf(argument, values));
    if (program) {
      await run(program, args, cwd);
    }
  };

  const prepare = async (values: CommandValues): Promise<void> => {
    if (values.repositories.length > 0) {
      await runCommand(commands.prepare, values, root);
    }
  };

  const worktreeOf = async (branch: string): Promise<string | undefined> => {
    const list = await run('git', ['-C', root, 'worktree', 'list', '--porcelain']);
    const block = list
      .split('\n\n')
      .map((entry) => entry.split('\n'))
      .find((entry) => entry.includes(`branch refs/heads/${branch}`));
    return block?.find((line) => line.startsWith('worktree '))?.slice('worktree '.length);
  };

  const needsAttach = async (worktree: string, name: string, wantedBranch: string | undefined): Promise<boolean> => {
    const dir = repositoryDir(worktree, name);
    if (!existsSync(dir)) {
      return true;
    }
    return wantedBranch !== undefined && (await outputOf('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'])) !== wantedBranch;
  };

  const keepReasonOf = async (worktree: string): Promise<string | undefined> => {
    const reposDir = join(worktree, 'repos');
    const nested = (existsSync(reposDir) ? readdirSync(reposDir) : [])
      .map((name) => ({ dir: repositoryDir(worktree, name), label: name }))
      .filter(({ dir }) => existsSync(join(dir, '.git')));
    for (const { dir, label } of [{ dir: worktree, label: 'the worktree' }, ...nested]) {
      const reason = await unsavedWorkOf(dir, label);
      if (reason !== undefined) {
        return reason;
      }
    }
    return undefined;
  };

  return {
    kind: 'script',
    repositoryRoot: root,
    ensure: ({ branch, repositories, repositoryBranches }: EnvironmentRequest) =>
      queue.run(root, async () => {
        const existing = await worktreeOf(branch);
        if (existing) {
          const attaching = [];
          for (const name of repositories) {
            if (await needsAttach(existing, name, repositoryBranches[name])) {
              attaching.push(name);
            }
          }
          if (attaching.length > 0 && commands.attach.length > 0) {
            const values = { branch, repositories: attaching, repositoryBranches, worktree: existing };
            await prepare(values);
            await runCommand(commands.attach, values, existing);
          }
          return existing;
        }
        const values = { branch, repositories, repositoryBranches, worktree: '' };
        await prepare(values);
        await runCommand(commands.create, values, root);
        const created = await worktreeOf(branch);
        if (!created) {
          throw new Error(`the create command '${commands.create.join(' ')}' made no git worktree of ${root} for the branch ${branch}`);
        }
        return created;
      }),
    fingerprint: worktreeFingerprint,
    release: (worktreeDir: string, { force }: ReleaseOptions): Promise<Release> =>
      queue.run(root, async (): Promise<Release> => {
        if (!existsSync(worktreeDir)) {
          return { removed: true };
        }
        const reason = force ? undefined : await keepReasonOf(worktreeDir);
        if (reason !== undefined) {
          return { removed: false, reason };
        }
        if (commands.remove.length > 0) {
          await runCommand(commands.remove, { branch: '', repositories: [], repositoryBranches: {}, worktree: worktreeDir }, root);
        } else {
          await run('git', ['-C', root, 'worktree', 'remove', '--force', worktreeDir]);
        }
        return { removed: true };
      }),
  };
}
