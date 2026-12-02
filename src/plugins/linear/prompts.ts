import { readFileSync } from 'node:fs';
import { ASSIGN_TO_ME } from '../../domain/work.ts';
import type { SourceFacts } from '../../ports/source.ts';
import type { LinearWatchFilter } from './schemas.ts';

export const LIST_ISSUES_PROMPT = readFileSync(new URL('./prompts/list-issues.md', import.meta.url), 'utf8');
export const READ_ISSUE_PROMPT = readFileSync(new URL('./prompts/read-issue.md', import.meta.url), 'utf8');
export const UPDATE_ISSUE_PROMPT = readFileSync(new URL('./prompts/update-issue.md', import.meta.url), 'utf8');

export function describeFilter({ statuses, labels, assignee }: LinearWatchFilter): string {
  return [
    statuses.length > 0
      ? `Take only the issues whose status is one of: ${quoted(statuses)}.`
      : 'Take only the issues whose status has the type backlog or unstarted, for example "Backlog" and "Todo".',
    labels.length > 0 ? `Take only the issues that have every one of these labels: ${quoted(labels)}.` : '',
    assignee ? `Take only the issues assigned to "${assignee}".` : 'Take every assignee, and also the issues without one.',
  ]
    .filter((line) => line !== '')
    .join(' ');
}

export function addsLabel({ status, archived }: SourceFacts, label: string): boolean {
  return status !== undefined && archived === undefined && label !== '';
}

export function assigneeOf({ assignee }: SourceFacts): string | undefined {
  return assignee === undefined || assignee === '' ? undefined : assignee;
}

export function describeChanges(facts: SourceFacts, label: string): string[] {
  const { status, title, description } = facts;
  return [
    status === undefined ? '' : `Set the status to "${status}". Do nothing when the issue already has this status.`,
    addsLabel(facts, label) ? `Add the label "${label}" when the issue has not got it. Keep the other labels.` : '',
    describeAssignee(assigneeOf(facts)),
    title === undefined ? '' : `Set the title to: ${title}`,
    description === undefined
      ? ''
      : `Set the description to the text between the two lines of five equals signs, with the sections and the Markdown as they are:\n=====\n${description}\n=====`,
  ]
    .filter((change) => change !== '')
    .map((change) => `- ${change}`);
}

function describeAssignee(assignee: string | undefined): string {
  if (assignee === undefined) {
    return '';
  }
  if (assignee === ASSIGN_TO_ME) {
    return 'Assign the issue to yourself, the person your Linear tools work as. Do nothing when the issue is already assigned to you.';
  }
  return `Assign the issue to the person whose name, display name or email is "${assignee}", ignoring case. Do nothing when the issue is already assigned to this person. When nobody matches, write no file, stop and say so.`;
}

function quoted(names: string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}
