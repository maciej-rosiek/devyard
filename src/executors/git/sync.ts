import type { CheckoutSync } from '../../domain/review-scopes.ts';
import { lines, outputOf, run, succeeds } from '../../shared/command.ts';
import { checkoutsOf } from './checkouts.ts';

export interface BranchCheckout {
  name: string;
  dir: string;
  branch: string;
}

export async function branchCheckoutsOf(worktreeDir: string, repositories: string[]): Promise<BranchCheckout[]> {
  if (worktreeDir === '') {
    return [];
  }
  const checkouts = await checkoutsOf(worktreeDir, repositories);
  return Promise.all(
    checkouts.map(async (checkout) => ({ ...checkout, branch: await outputOf('git', ['rev-parse', '--abbrev-ref', 'HEAD'], checkout.dir) })),
  );
}

export function hasCommit(dir: string, sha: string): Promise<boolean> {
  return succeeds('git', ['cat-file', '-e', `${sha}^{commit}`], dir);
}

export async function fetchOrigin(dir: string): Promise<void> {
  await run('git', ['fetch', '--quiet', 'origin'], dir);
}

async function countOf(dir: string, range: string): Promise<number> {
  return Number(await outputOf('git', ['rev-list', '--count', range], dir)) || 0;
}

export async function syncOf(dir: string, headSha: string): Promise<CheckoutSync> {
  const uncommitted = lines(await outputOf('git', ['status', '--porcelain', '--untracked-files=no'], dir)).length > 0;
  if (!(await hasCommit(dir, headSha))) {
    return { state: 'missing', ahead: 0, behind: 0, uncommitted };
  }
  const [ahead, behind] = await Promise.all([countOf(dir, `${headSha}..HEAD`), countOf(dir, `HEAD..${headSha}`)]);
  const state = ahead === 0 && behind === 0 ? 'same' : behind === 0 ? 'ahead' : ahead === 0 ? 'behind' : 'diverged';
  return { state, ahead, behind, uncommitted };
}

export async function fastForward(dir: string, headSha: string): Promise<void> {
  await run('git', ['merge', '--ff-only', '--quiet', headSha], dir);
}
