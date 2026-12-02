import { createHash } from 'node:crypto';
import { checkoutsOf, CONTRACT_PREFIX } from './checkouts.ts';
import { lines, outputOf } from '../../shared/command.ts';

export async function worktreeFingerprint(worktreeDir: string, repositories: string[]): Promise<string> {
  const hash = createHash('sha256');
  for (const { name, dir } of await checkoutsOf(worktreeDir, repositories)) {
    const outside = ['--', '.', `:!${CONTRACT_PREFIX}`];
    const [diff, untracked] = await Promise.all([
      outputOf('git', ['diff', 'HEAD', ...outside], dir),
      outputOf('git', ['ls-files', '--others', '--exclude-standard', ...outside], dir),
    ]);
    const untrackedHashes = untracked === '' ? '' : await outputOf('git', ['hash-object', ...lines(untracked)], dir);
    hash.update(`${name}\n${diff}\n${untracked}\n${untrackedHashes}\n`);
  }
  return hash.digest('hex');
}
