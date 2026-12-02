import { checkoutsOf, CONTRACT_PREFIX } from './checkouts.ts';
import { lines, outputOf } from '../../shared/command.ts';

const REPOSITORIES_PREFIX = 'repos/';

export async function uncommittedFiles(worktreeDir: string, repositories: string[]): Promise<string[]> {
  const checkouts = await checkoutsOf(worktreeDir, repositories);
  const workspace = checkouts.filter(({ dir }) => dir === worktreeDir);
  const repositoryCheckouts = checkouts.filter(({ dir }) => dir !== worktreeDir);
  const workspaceFiles = (await Promise.all(workspace.map(({ dir }) => statusOf(dir, ''))))
    .flat()
    .filter((file) => !file.startsWith(CONTRACT_PREFIX) && !file.startsWith(REPOSITORIES_PREFIX));
  const repositoryFiles = await Promise.all(repositoryCheckouts.map(({ name, dir }) => statusOf(dir, `${name}: `)));
  return [...workspaceFiles, ...repositoryFiles.flat()];
}

async function statusOf(dir: string, prefix: string): Promise<string[]> {
  const status = await outputOf('git', ['status', '--porcelain', '--untracked-files=all'], dir);
  return lines(status).map((line) => `${prefix}${line.slice(3)}`);
}
