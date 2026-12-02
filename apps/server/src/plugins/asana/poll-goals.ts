import type { IssueGroup, SourceIssue } from '../../ports/source.ts';
import type { AsanaWatchFilter, AsanaTask } from './schemas.ts';
import { sectionSchema, taskSchema } from './schemas.ts';
import { groupOwnerOf, isOwnedBy, TASK_FIELDS } from './task-fields.ts';
import { taskNameOf } from './task-names.ts';
import { inParallel, issuesOfTree, matchingChildren, OPEN_TASKS, openSubtasks } from './poll-tree.ts';
import type { PollContext, TreePlace } from './poll-tree.ts';

const RANK_PER_SECTION = 10_000;

interface GroupTask {
  task: AsanaTask;
  section: string;
  rank: number;
}

export async function pollGoals(context: PollContext, filter: AsanaWatchFilter): Promise<SourceIssue[]> {
  const { rest, config, userGid } = context;
  const sections = await rest.list(`/projects/${config.project}/sections`, ['name'], sectionSchema);
  const wanted = config.groupSections.filter((name) => filter.sections.length === 0 || filter.sections.includes(name));
  const groupTasks: GroupTask[] = [];
  for (const [sectionIndex, sectionName] of wanted.entries()) {
    const section = sections.find((candidate) => candidate.name === sectionName);
    if (!section) {
      throw new Error(`the Asana project ${config.project} has no section "${sectionName}"`);
    }
    const tasks = await rest.list(`/sections/${section.gid}/tasks`, TASK_FIELDS, taskSchema, OPEN_TASKS);
    tasks
      .filter((task) => !task.completed)
      .filter((task) => filter.groups === 'all' || isOwnedBy(task, userGid, config.ownerFields))
      .forEach((task, taskIndex) => groupTasks.push({ task, section: sectionName, rank: sectionIndex * RANK_PER_SECTION + taskIndex }));
  }
  const issuesOfGroups = await inParallel(groupTasks, (groupTask) => issuesOfGroup(context, groupTask));
  return issuesOfGroups.flat();
}

async function issuesOfGroup(context: PollContext, { task, section, rank }: GroupTask): Promise<SourceIssue[]> {
  const { config } = context;
  const name = taskNameOf(task.name, config.keyPattern);
  const group: IssueGroup = {
    key: name.key || task.gid,
    title: name.title,
    url: task.permalink_url,
    open: config.openSections.includes(section),
    rank,
    owner: groupOwnerOf(task, context.userGid, config.ownerFields),
  };
  const children = matchingChildren(context, await openSubtasks(context, task.gid));
  const place: TreePlace = { group, inheritedStatus: config.statusField === '' ? section : '', parentId: undefined, filtersChildren: false };
  const trees = await inParallel(children, (child) => issuesOfTree(context, child, config.depth - 1, place));
  return trees.flat();
}
