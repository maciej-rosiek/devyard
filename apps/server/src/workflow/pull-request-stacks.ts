import type { OpenPullRequest } from '../domain/work.ts';

export interface PullRequestStack {
  repository: string;
  pullRequests: OpenPullRequest[];
}

export interface TakeOverShare {
  pullRequests: OpenPullRequest[];
  extras: OpenPullRequest[][];
}

export interface TakeOverPlan {
  own: TakeOverShare;
  issues: { externalId: string; share: TakeOverShare }[];
}

export function stackedOn(pullRequest: OpenPullRequest, pullRequests: OpenPullRequest[]): OpenPullRequest | undefined {
  return pullRequests.find(
    (other) => other !== pullRequest && other.repository === pullRequest.repository && other.branch === pullRequest.baseBranch,
  );
}

export function stacksOf(pullRequests: OpenPullRequest[]): PullRequestStack[] {
  const stacks: PullRequestStack[] = [];
  for (const bottom of pullRequests.filter((pullRequest) => stackedOn(pullRequest, pullRequests) === undefined)) {
    const members = [bottom];
    for (let index = 0; index < members.length; index += 1) {
      members.push(...pullRequests.filter((pullRequest) => stackedOn(pullRequest, pullRequests) === members[index]));
    }
    stacks.push({ repository: bottom.repository, pullRequests: members });
  }
  return stacks.sort((first, second) => lowestNumber(first) - lowestNumber(second));
}

export function topOf(stack: PullRequestStack): OpenPullRequest | undefined {
  const tops = stack.pullRequests.filter((pullRequest) => !stack.pullRequests.some((other) => stackedOn(other, stack.pullRequests) === pullRequest));
  return tops.sort((first, second) => second.number - first.number)[0];
}

export function topBranches(pullRequests: OpenPullRequest[]): Record<string, string> {
  const branches: Record<string, string> = {};
  for (const stack of stacksOf(pullRequests)) {
    const top = topOf(stack);
    if (top && branches[stack.repository] === undefined) {
      branches[stack.repository] = top.branch;
    }
  }
  return branches;
}

export function lowestNumber(stack: PullRequestStack): number {
  return Math.min(...stack.pullRequests.map((pullRequest) => pullRequest.number));
}

export function planTakeOver(pullRequests: OpenPullRequest[], coveredIssues: string[]): TakeOverPlan {
  const stacks = stacksOf(pullRequests);
  if (oneStackPerRepository(stacks) || coveredIssues.length === 0) {
    return { own: shareOf(stacks), issues: [] };
  }
  const own: PullRequestStack[] = [];
  const ofIssue = new Map<string, PullRequestStack[]>();
  for (const stack of stacks) {
    const issue = topOf(stack)?.linkedIssue ?? '';
    if (coveredIssues.includes(issue)) {
      ofIssue.set(issue, [...(ofIssue.get(issue) ?? []), stack]);
    } else {
      own.push(stack);
    }
  }
  return { own: shareOf(own), issues: [...ofIssue].map(([externalId, issueStacks]) => ({ externalId, share: shareOf(issueStacks) })) };
}

function oneStackPerRepository(stacks: PullRequestStack[]): boolean {
  return new Set(stacks.map((stack) => stack.repository)).size === stacks.length;
}

function shareOf(stacks: PullRequestStack[]): TakeOverShare {
  const kept: PullRequestStack[] = [];
  const extras: PullRequestStack[] = [];
  for (const stack of stacks) {
    (kept.some((other) => other.repository === stack.repository) ? extras : kept).push(stack);
  }
  return { pullRequests: kept.flatMap((stack) => stack.pullRequests), extras: extras.map((stack) => stack.pullRequests) };
}
