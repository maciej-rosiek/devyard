import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { errorMessage } from '../../shared/errors.ts';
import { run } from '../../shared/command.ts';

async function checkedUnsavedWork(checkout: string, label: string): Promise<string | undefined> {
  if ((await run('git', ['-C', checkout, 'status', '--porcelain'])).trim() !== '') {
    return `${label} has uncommitted changes`;
  }
  const holders = await run('git', [
    '-C',
    checkout,
    'for-each-ref',
    '--count=1',
    '--contains',
    'HEAD',
    '--format=%(refname)',
    'refs/heads',
    'refs/remotes',
  ]);
  return holders.trim() === '' ? `${label} has commits that no branch holds` : undefined;
}

export async function unsavedWorkOf(checkout: string, label: string): Promise<string | undefined> {
  if (!existsSync(join(checkout, '.git'))) {
    return `${label} is not a git checkout`;
  }
  try {
    return await checkedUnsavedWork(checkout, label);
  } catch (error) {
    return `git cannot check ${label}: ${errorMessage(error)}`;
  }
}
