import { readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { CheckoutPatch, PatchedFile } from '../../domain/review-guide.ts';
import { DEFAULT_BRANCH, WORKTREE_HEAD } from '../../domain/review-scopes.ts';
import type { DiffRange } from '../../domain/review-scopes.ts';
import { existingFileInside } from '../../shared/files.ts';
import { checkoutsOf, CONTRACT_PREFIX } from './checkouts.ts';
import { lines, outputOf } from '../../shared/command.ts';

const MAX_COUNTED_BYTES = 1_000_000;
const WITHOUT_CONTRACT = ['--', '.', `:(exclude)${CONTRACT_PREFIX}`];

interface CheckoutChanges {
  repository: string;
  base: string;
  files: PatchedFile[];
}

interface RangeCheckout {
  dir: string;
  range: DiffRange;
}

async function rangeCheckouts(worktreeDir: string, repositories: string[], ranges: DiffRange[] | null): Promise<RangeCheckout[]> {
  if (worktreeDir === '') {
    return [];
  }
  const checkouts = await checkoutsOf(worktreeDir, repositories);
  const wanted = ranges ?? checkouts.map(({ name }) => ({ repository: name, baseBranch: DEFAULT_BRANCH, headSha: WORKTREE_HEAD }));
  return wanted.flatMap((range) => {
    const checkout = checkouts.find((candidate) => candidate.name === range.repository);
    return checkout ? [{ dir: checkout.dir, range }] : [];
  });
}

async function baseOf({ dir, range }: RangeCheckout): Promise<string> {
  const head = range.headSha === WORKTREE_HEAD ? 'HEAD' : range.headSha;
  const target = range.baseBranch === DEFAULT_BRANCH ? 'origin/HEAD' : `origin/${range.baseBranch}`;
  return (await outputOf('git', ['merge-base', head, target], dir)) || head;
}

export async function repositoryFileOf(worktreeDir: string, repositories: string[], path: string): Promise<string | undefined> {
  const wanted = join(worktreeDir, path);
  const checkout = (await checkoutsOf(worktreeDir, repositories)).find((candidate) => wanted.startsWith(candidate.dir + sep));
  const inCheckout = checkout ? relative(checkout.dir, wanted).split(sep).join('/') : '';
  const file = checkout ? existingFileInside(checkout.dir, inCheckout) : undefined;
  if (!checkout || !file || inCheckout.startsWith(CONTRACT_PREFIX)) {
    return undefined;
  }
  const listed = await outputOf('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', inCheckout], checkout.dir);
  return lines(listed).includes(inCheckout) ? file : undefined;
}

function lineCount(file: string): number {
  return statSync(file).size > MAX_COUNTED_BYTES ? 0 : readFileSync(file, 'utf8').split('\n').length - 1;
}

async function changedFiles({ dir, range }: RangeCheckout, base: string): Promise<PatchedFile[]> {
  const worktree = range.headSha === WORKTREE_HEAD;
  const span = worktree ? [base] : [base, range.headSha];
  const [statuses, counts, untracked] = await Promise.all([
    outputOf('git', ['diff', '--no-renames', '--name-status', ...span], dir),
    outputOf('git', ['diff', '--no-renames', '--numstat', ...span], dir),
    worktree ? outputOf('git', ['ls-files', '--others', '--exclude-standard'], dir) : Promise.resolve(''),
  ]);
  const countOf = new Map(
    lines(counts).map((line) => {
      const [added = '0', removed = '0', path = ''] = line.split('\t');
      return [path, { added: Number(added) || 0, removed: Number(removed) || 0 }] as const;
    }),
  );
  const tracked = lines(statuses).map((line) => {
    const [status = 'M', path = ''] = line.split('\t');
    return { path, status, ...(countOf.get(path) ?? { added: 0, removed: 0 }) };
  });
  const added = lines(untracked).map((path) => ({ path, status: '?', added: lineCount(join(dir, path)), removed: 0 }));
  return [...tracked, ...added]
    .filter((file) => !file.path.startsWith(CONTRACT_PREFIX))
    .sort((first, second) => first.path.localeCompare(second.path));
}

export async function changesOf(worktreeDir: string, repositories: string[], ranges: DiffRange[] | null = null): Promise<CheckoutChanges[]> {
  const changes = await Promise.all(
    (await rangeCheckouts(worktreeDir, repositories, ranges)).map(async (checkout) => {
      const base = await baseOf(checkout);
      return { repository: checkout.range.repository, base, files: await changedFiles(checkout, base) };
    }),
  );
  return changes.filter((checkout) => checkout.files.length > 0);
}

export async function diffOf(
  worktreeDir: string,
  repositories: string[],
  ranges: DiffRange[] | null,
  repository: string,
  path: string,
): Promise<string> {
  const checkout = (await rangeCheckouts(worktreeDir, repositories, ranges)).find((candidate) => candidate.range.repository === repository);
  const base = checkout ? await baseOf(checkout) : '';
  const file = checkout && (await changedFiles(checkout, base)).find((candidate) => candidate.path === path);
  if (!checkout || !file) {
    throw new Error(`${repository} has no change in ${path}`);
  }
  if (file.status === '?') {
    return outputOf('git', ['diff', '--no-index', '--', '/dev/null', path], checkout.dir);
  }
  const head = checkout.range.headSha === WORKTREE_HEAD ? [] : [checkout.range.headSha];
  return outputOf('git', ['diff', '--no-renames', base, ...head, '--', path], checkout.dir);
}

export async function patchesOf(worktreeDir: string, repositories: string[], ranges: DiffRange[] | null = null): Promise<CheckoutPatch[]> {
  const patches = await Promise.all(
    (await rangeCheckouts(worktreeDir, repositories, ranges)).map(async (checkout) => {
      const base = await baseOf(checkout);
      const files = await changedFiles(checkout, base);
      const head = checkout.range.headSha === WORKTREE_HEAD ? [] : [checkout.range.headSha];
      const tracked = await outputOf('git', ['diff', '--no-renames', base, ...head, ...WITHOUT_CONTRACT], checkout.dir);
      const untracked = await Promise.all(
        files
          .filter((file) => file.status === '?')
          .map((file) => outputOf('git', ['diff', '--no-index', '--', '/dev/null', file.path], checkout.dir)),
      );
      return { repository: checkout.range.repository, base, files, patch: [tracked, ...untracked].filter((part) => part !== '').join('\n') };
    }),
  );
  return patches.filter((checkout) => checkout.files.length > 0);
}
