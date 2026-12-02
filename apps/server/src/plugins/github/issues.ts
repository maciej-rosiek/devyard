import type { IssueGroup, IssueOwner, SourceComment } from '../../domain/work.ts';
import type { SourceIssue } from '../../ports/source.ts';
import { externalIdOf, itemKeyOf, statusOf } from './config.ts';
import type { Ancestor, GithubSourceConfig, ListedIssue } from './schemas.ts';

interface Assigned {
  assignees: { login: string }[];
}

export function isGroupIssue(issue: Pick<Ancestor, 'issueType'>, config: GithubSourceConfig): boolean {
  const name = issue.issueType?.name.toLowerCase();
  return name !== undefined && config.groupTypes.some((type) => type.toLowerCase() === name);
}

export function sourceIssueOf(repository: string, issue: ListedIssue, login: string, config: GithubSourceConfig): SourceIssue {
  const statusLabels = new Set(config.statusLabels.map((status) => status.toLowerCase()));
  const { milestone, parent } = issue;
  const group = typeGroupOf(issue, login, config) ?? milestoneGroupOf(repository, issue, config);
  return {
    externalId: externalIdOf(repository, issue.number),
    key: itemKeyOf(repository, issue.number),
    url: issue.url,
    title: issue.title,
    body: '',
    sourceStatus: statusOf(issue, config),
    sourceUpdatedAt: issue.updatedAt,
    owner: ownerOf(issue, login),
    ...(parent && !isGroupIssue(parent, config) ? { parentId: externalIdOf(parent.repository.nameWithOwner, parent.number) } : {}),
    ...(group === undefined ? {} : { group }),
    properties: {
      repository,
      type: issue.issueType?.name ?? '',
      assignee: issue.assignees.map((assignee) => assignee.login).join(', '),
      labels: issue.labels.map((label) => label.name).filter((name) => !statusLabels.has(name.toLowerCase())),
      milestone: milestone?.title ?? '',
      createdBy: issue.author?.login ?? '',
      createdAt: issue.createdAt,
      assignedToViewer: issue.assignees.some((assignee) => assignee.login === login),
    },
  };
}

export function commentsOf(comments: { author?: { login: string } | null; body: string; createdAt: string; url: string }[]): SourceComment[] {
  return comments
    .map(({ author, body, createdAt, url }) => ({ author: author?.login ?? '', body, createdAt, url }))
    .toSorted((first, second) => first.createdAt.localeCompare(second.createdAt));
}

function ancestorsOf({ parent }: ListedIssue): Ancestor[] {
  const grandparent = parent?.parent ?? undefined;
  const greatGrandparent = grandparent?.parent ?? undefined;
  return [parent ?? undefined, grandparent, greatGrandparent].filter((ancestor) => ancestor !== undefined);
}

function typeGroupOf(issue: ListedIssue, login: string, config: GithubSourceConfig): IssueGroup | undefined {
  const ancestor = ancestorsOf(issue).find((candidate) => isGroupIssue(candidate, config));
  if (ancestor === undefined) {
    return undefined;
  }
  return {
    key: externalIdOf(ancestor.repository.nameWithOwner, ancestor.number),
    title: ancestor.title,
    url: ancestor.url,
    open: true,
    rank: ancestor.number,
    owner: ownerOf(ancestor, login),
  };
}

function milestoneGroupOf(repository: string, { milestone, url }: ListedIssue, config: GithubSourceConfig): IssueGroup | undefined {
  if (config.groupBy !== 'milestone' || !milestone) {
    return undefined;
  }
  return {
    key: `${repository}/milestone/${milestone.number}`,
    title: milestone.title,
    url: url.replace(/\/issues\/\d+$/, `/milestone/${milestone.number}`),
    open: true,
    rank: milestone.number,
  };
}

function ownerOf({ assignees }: Assigned, login: string): IssueOwner {
  if (assignees.length === 0) {
    return 'none';
  }
  return assignees.some((assignee) => assignee.login === login) ? 'you' : 'other';
}
