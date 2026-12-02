import { z } from 'zod';
import { outputOf, run } from '../shared/command.ts';
import type { CodeHost, PullRequestLink } from '../ports/code-host.ts';
import { openPullRequestsOfBranches, pullRequestActivity } from './github-activity.ts';
import { withRateLimit } from './github-rate-limit.ts';
import { closedPullRequests, githubPathOf, openPullRequestsLinking } from './github-pull-requests.ts';
import type { RunGh } from './github-pull-requests.ts';

const pullRequestListSchema = z.array(
  z.object({ number: z.number(), url: z.string(), state: z.string(), isDraft: z.boolean().default(false), title: z.string().default('') }),
);

export function createGithubCodeHost(rawGh: RunGh): CodeHost {
  const runGh = withRateLimit(rawGh);
  return {
    kind: 'github',
    repositoryOf: (remoteUrl) => {
      const path = githubPathOf(remoteUrl);
      return path ? { path: `${path.owner}/${path.name}`, name: path.name } : undefined;
    },
    branchUrl: (repository, branch) => `https://github.com/${repository.path}/tree/${branch}`,
    newestPullRequest: async (repository, branch) =>
      newestOf(
        await outputOf('gh', [
          'pr',
          'list',
          '--repo',
          repository.path,
          '--head',
          branch,
          '--state',
          'all',
          '--limit',
          '1',
          '--json',
          'number,url,state,isDraft,title',
        ]),
      ),
    openPullRequestsLinking: (repositories, issues) => openPullRequestsLinking(runGh, repositories, issues),
    closedPullRequests: (urls) => closedPullRequests(runGh, urls),
    openPullRequestsOfBranches: (repositories, branches) => openPullRequestsOfBranches(runGh, repositories, branches),
    pullRequestActivity: (url) => pullRequestActivity(runGh, url),
    openDraftPullRequest: async ({ remoteUrl, head, base, title, body }) => {
      const path = githubPathOf(remoteUrl);
      if (!path) {
        throw new Error(`${remoteUrl} is not a GitHub repository`);
      }
      const output = await runGh([
        'pr',
        'create',
        '--repo',
        `${path.owner}/${path.name}`,
        '--head',
        head,
        '--base',
        base,
        '--draft',
        '--title',
        title,
        '--body',
        body,
      ]);
      const url = output
        .trim()
        .split('\n')
        .findLast((line) => line.startsWith('https://'));
      if (url === undefined) {
        throw new Error(`gh pr create printed no pull request URL: ${output.trim()}`);
      }
      return url;
    },
  };
}

export const githubCodeHost: CodeHost = createGithubCodeHost((args) => run('gh', args));

function newestOf(json: string): PullRequestLink | undefined {
  try {
    const parsed = pullRequestListSchema.safeParse(JSON.parse(json));
    const pullRequest = parsed.success ? parsed.data[0] : undefined;
    if (!pullRequest) {
      return undefined;
    }
    const state = pullRequest.isDraft ? 'draft' : pullRequest.state.toLowerCase();
    return { url: pullRequest.url, label: `#${pullRequest.number} ${state}`, title: pullRequest.title };
  } catch {
    return undefined;
  }
}
