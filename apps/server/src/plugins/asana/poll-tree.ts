import type { IssueGroup, SourceIssue } from '../../ports/source.ts';
import type { AsanaRest } from './rest.ts';
import { taskSchema } from './schemas.ts';
import type { AsanaSourceConfig, AsanaTask } from './schemas.ts';
import { displayOf, fieldNamed, ownerOf, shownProperties, TASK_FIELDS } from './task-fields.ts';
import { taskNameOf } from './task-names.ts';

const PARALLEL_REQUESTS = 6;

export const OPEN_TASKS = { completed_since: 'now' };

export interface PollContext {
  rest: AsanaRest;
  config: AsanaSourceConfig;
  userGid: string;
}

export interface TreePlace {
  group: IssueGroup | undefined;
  inheritedStatus: string;
  parentId: string | undefined;
  filtersChildren: boolean;
}

export async function openSubtasks({ rest }: PollContext, taskGid: string): Promise<AsanaTask[]> {
  const subtasks = await rest.list(`/tasks/${taskGid}/subtasks`, TASK_FIELDS, taskSchema);
  return subtasks.filter((subtask) => !subtask.completed);
}

export function matchingChildren(context: PollContext, children: AsanaTask[]): AsanaTask[] {
  const childName = context.config.childName === '' ? undefined : new RegExp(context.config.childName);
  return children.filter((child) => childName === undefined || childName.test(child.name));
}

export async function issuesOfTree(context: PollContext, task: AsanaTask, levelsBelow: number, place: TreePlace): Promise<SourceIssue[]> {
  const issue = issueOf(context, task, place);
  if (levelsBelow === 0) {
    return [issue];
  }
  const children = await openSubtasks(context, task.gid);
  const below = place.filtersChildren ? matchingChildren(context, children) : children;
  const childPlace: TreePlace = { group: place.group, inheritedStatus: issue.sourceStatus, parentId: task.gid, filtersChildren: false };
  const subtrees = await inParallel(below, (child) => issuesOfTree(context, child, levelsBelow - 1, childPlace));
  return [issue, ...subtrees.flat()];
}

export function issueOf({ config, userGid }: PollContext, task: AsanaTask, { group, inheritedStatus, parentId }: TreePlace): SourceIssue {
  const { key, title } = taskNameOf(task.name, config.keyPattern);
  const ownStatus = config.statusField === '' ? '' : displayOf(fieldNamed(task, config.statusField));
  return {
    externalId: task.gid,
    url: task.permalink_url,
    title,
    body: '',
    sourceStatus: ownStatus || inheritedStatus,
    sourceUpdatedAt: task.modified_at,
    properties: shownProperties(task, config.shownFields),
    ...(key === '' ? {} : { key }),
    ...(parentId === undefined ? {} : { parentId }),
    ...(group === undefined ? {} : { group }),
    owner: ownerOf(task, userGid),
  };
}

export async function inParallel<T, R>(values: T[], work: (value: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < values.length) {
      const index = next;
      next += 1;
      const value = values[index];
      if (value !== undefined) {
        results[index] = await work(value);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL_REQUESTS, values.length) }, worker));
  return results;
}
