import { ASSIGN_TO_ME } from '../../domain/work.ts';
import type { PullRequestReport } from '../../domain/work.ts';
import type { SourceFacts } from '../../ports/source.ts';
import { CLOSED, statusesOf } from './config.ts';
import type { IssueRef } from './config.ts';
import { ghJson } from './gh.ts';
import type { RunGh } from './gh.ts';
import { issueTargetSchema, TARGET_FIELDS } from './schemas.ts';
import type { GithubSourceConfig, IssueTarget } from './schemas.ts';

interface NameChanges {
  add: string[];
  remove: string[];
}

export async function applyFacts(
  gh: RunGh,
  config: GithubSourceConfig,
  { repository, number }: IssueRef,
  facts: SourceFacts,
  viewerLogin: () => Promise<string>,
): Promise<void> {
  const pullRequests = config.pullRequestComments ? (facts.pullRequests ?? []) : [];
  const status = facts.status === undefined || facts.status === '' ? undefined : statusNamed(config, facts.status);
  const assignee = facts.assignee === undefined || facts.assignee === '' ? undefined : facts.assignee;
  if (status === undefined && assignee === undefined && facts.title === undefined && facts.description === undefined && pullRequests.length === 0) {
    return;
  }
  const issue = ['--repo', repository];
  const target = await ghJson(gh, issueTargetSchema, ['issue', 'view', String(number), ...issue, '--json', TARGET_FIELDS]);
  const labels = labelChanges(config, target, status, facts.archived === undefined);
  const assignees =
    assignee === undefined ? { add: [], remove: [] } : assigneeChanges(target, assignee === ASSIGN_TO_ME ? await viewerLogin() : assignee);
  const edits = [
    ...(facts.title === undefined || facts.title === target.title ? [] : ['--title', facts.title]),
    ...(facts.description === undefined || facts.description === target.body ? [] : ['--body', facts.description]),
    ...labels.add.flatMap((label) => ['--add-label', label]),
    ...labels.remove.flatMap((label) => ['--remove-label', label]),
    ...assignees.add.flatMap((login) => ['--add-assignee', login]),
    ...assignees.remove.flatMap((login) => ['--remove-assignee', login]),
  ];
  if (edits.length > 0) {
    await gh(['issue', 'edit', String(number), ...issue, ...edits]);
  }
  const closed = target.state.toUpperCase() === 'CLOSED';
  if (status === CLOSED && !closed) {
    await gh(['issue', 'close', String(number), ...issue, '--reason', facts.archived === 'dropped' ? 'not planned' : 'completed']);
  } else if (status !== undefined && status !== CLOSED && closed) {
    await gh(['issue', 'reopen', String(number), ...issue]);
  }
  for (const pullRequest of pullRequests.filter((report) => !target.comments.some((comment) => comment.body.includes(report.url)))) {
    await gh(['issue', 'comment', String(number), ...issue, '--body', commentOf(pullRequest)]);
  }
}

function statusNamed(config: GithubSourceConfig, status: string): string {
  const statuses = statusesOf(config);
  const named = statuses.find((candidate) => candidate.toLowerCase() === status.toLowerCase());
  if (named === undefined) {
    throw new Error(`the GitHub source has no status "${status}". Its statuses are ${statuses.join(', ')}`);
  }
  return named;
}

function labelChanges(config: GithubSourceConfig, target: IssueTarget, status: string | undefined, marks: boolean): NameChanges {
  if (status === undefined) {
    return { add: [], remove: [] };
  }
  const present = new Map(target.labels.map((label) => [label.name.toLowerCase(), label.name]));
  const statusLabel = config.statusLabels.includes(status) ? [status] : [];
  const marker = marks && config.label !== '' ? [config.label] : [];
  const others = status === CLOSED ? [] : config.statusLabels.filter((label) => label !== status);
  return {
    add: [...statusLabel, ...marker].filter((label) => !present.has(label.toLowerCase())),
    remove: others.flatMap((label) => present.get(label.toLowerCase()) ?? []),
  };
}

function assigneeChanges(target: IssueTarget, login: string): NameChanges {
  const current = target.assignees.map((assignee) => assignee.login);
  const isWanted = (candidate: string): boolean => candidate.toLowerCase() === login.toLowerCase();
  return {
    add: current.some(isWanted) ? [] : [login],
    remove: current.filter((candidate) => !isWanted(candidate)),
  };
}

function commentOf({ url, title, comment }: PullRequestReport): string {
  if (comment !== '') {
    return comment.includes(url) ? comment : `${comment}\n\n${url}`;
  }
  return `Pull request: ${title} ${url}`;
}
