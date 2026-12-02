import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { outputOf } from '../../shared/command.ts';

export const CONTRACT_PREFIX = '.devyard/';

interface Checkout {
  name: string;
  dir: string;
}

export function repositoryDir(worktreeDir: string, repository: string): string {
  return join(worktreeDir, 'repos', repository);
}

export async function checkoutsOf(worktreeDir: string, repositories: string[]): Promise<Checkout[]> {
  if (worktreeDir === '') {
    return [];
  }
  const workspace = existsSync(join(worktreeDir, '.git'))
    ? [
        {
          name: basename(await outputOf('git', ['remote', 'get-url', 'origin'], worktreeDir)).replace(/\.git$/, '') || 'workspace',
          dir: worktreeDir,
        },
      ]
    : [];
  const reposDir = join(worktreeDir, 'repos');
  const attached = existsSync(reposDir) ? readdirSync(reposDir).sort() : [];
  const repositoryCheckouts = [...new Set([...repositories, ...attached])]
    .map((name) => ({ name, dir: repositoryDir(worktreeDir, name) }))
    .filter(({ dir }) => existsSync(join(dir, '.git')));
  return [...repositoryCheckouts, ...workspace];
}
