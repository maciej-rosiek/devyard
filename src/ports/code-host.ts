import type { Mergeable, ReviewDecision } from '../domain/pull-requests.ts';
import type { PullRequestState } from '../domain/triggers.ts';
import type { OpenPullRequest } from '../domain/work.ts';

export interface HostedRepository {
  path: string;
  name: string;
}

export interface PullRequestLink {
  url: string;
  label: string;
  title: string;
}

export interface NamedRemote {
  name: string;
  remoteUrl: string;
}

export interface LinkedIssue {
  externalId: string;
  url: string;
}

export interface PullRequestNote {
  id: string;
  kind: 'changes-requested' | 'comment' | 'other';
  author: string;
  body: string;
  url: string;
  at: string;
}

export interface PullRequestActivity {
  url: string;
  title: string;
  draft: boolean;
  state: PullRequestState;
  headSha: string;
  failedChecks: string[];
  reviewDecision: ReviewDecision;
  mergeable: Mergeable;
  updatedAt: string;
  notes: PullRequestNote[];
}

export interface OpenPullRequestSnapshot {
  url: string;
  title: string;
  draft: boolean;
  branch: string;
  headSha: string;
  failedChecks: string[];
  reviewDecision: ReviewDecision;
  mergeable: Mergeable;
  updatedAt: string;
}

export interface NewPullRequest {
  remoteUrl: string;
  head: string;
  base: string;
  title: string;
  body: string;
}

export interface CodeHost {
  kind: string;
  repositoryOf(remoteUrl: string): HostedRepository | undefined;
  branchUrl(repository: HostedRepository, branch: string): string;
  newestPullRequest(repository: HostedRepository, branch: string): Promise<PullRequestLink | undefined>;
  openPullRequestsLinking(repositories: NamedRemote[], issues: LinkedIssue[]): Promise<OpenPullRequest[]>;
  closedPullRequests(urls: string[]): Promise<string[]>;
  openPullRequestsOfBranches(repositories: NamedRemote[], branches: string[]): Promise<OpenPullRequestSnapshot[]>;
  pullRequestActivity(url: string): Promise<PullRequestActivity>;
  openDraftPullRequest(request: NewPullRequest): Promise<string>;
}
