import type { CodeHost } from '../../ports/code-host.ts';
import { RefreshingCache } from '../../shared/refreshing-cache.ts';
import { checkoutsOf } from './checkouts.ts';
import { outputOf } from '../../shared/command.ts';

const REFRESH_MS = 60_000;

interface RepositoryLink {
  repository: string;
  branchUrl: string;
  pullRequestUrl: string;
  pullRequestLabel: string;
  pullRequestTitle: string;
}

export class RepositoryLinks {
  private readonly cache = new RefreshingCache<RepositoryLink[]>(REFRESH_MS, []);

  of(codeHost: CodeHost, worktreeDir: string, branch: string, repositories: string[], version: number): RepositoryLink[] {
    if (worktreeDir === '') {
      return [];
    }
    return this.cache.valueOf(
      [codeHost.kind, worktreeDir, branch, ...repositories].join('\n'),
      () => linksOf(codeHost, worktreeDir, branch, repositories),
      version,
    );
  }
}

async function linksOf(codeHost: CodeHost, worktreeDir: string, branch: string, repositories: string[]): Promise<RepositoryLink[]> {
  const checkouts = await checkoutsOf(worktreeDir, repositories);
  const links = await Promise.all(checkouts.map(({ dir }) => linkOf(codeHost, dir, branch)));
  return links.flatMap((link) => link ?? []);
}

async function linkOf(codeHost: CodeHost, dir: string, branch: string): Promise<RepositoryLink | undefined> {
  const repository = codeHost.repositoryOf(await outputOf('git', ['remote', 'get-url', 'origin'], dir));
  if (!repository) {
    return undefined;
  }
  const [branchOnOrigin, pullRequest] = await Promise.all([
    outputOf('git', ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`], dir),
    codeHost.newestPullRequest(repository, branch),
  ]);
  return {
    repository: repository.name,
    branchUrl: branchOnOrigin === '' ? '' : codeHost.branchUrl(repository, branch),
    pullRequestUrl: pullRequest?.url ?? '',
    pullRequestLabel: pullRequest?.label ?? '',
    pullRequestTitle: pullRequest?.title ?? '',
  };
}
