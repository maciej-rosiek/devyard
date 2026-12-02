import type { IssueGroup, SourceIssue } from '../../ports/source.ts';
import { taskSchema, userSchema } from './schemas.ts';
import type { AsanaTask, AsanaWatchFilter } from './schemas.ts';
import { TASK_FIELDS } from './task-fields.ts';
import { inParallel, issuesOfTree, OPEN_TASKS } from './poll-tree.ts';
import type { PollContext } from './poll-tree.ts';

const PROJECT_FIELDS = ['projects.name', 'projects.permalink_url'];
const MY_TASK_FIELDS = [
  ...TASK_FIELDS,
  'assignee_section.name',
  ...PROJECT_FIELDS,
  ...PROJECT_FIELDS.map((field) => `parent.${field}`),
  ...PROJECT_FIELDS.map((field) => `parent.parent.${field}`),
];

export async function pollMyTasks(context: PollContext, workspace: string, filter: AsanaWatchFilter): Promise<SourceIssue[]> {
  const { rest, config } = context;
  const taskList = await rest.get('/users/me/user_task_list', ['name'], userSchema, { workspace });
  const tasks = (await rest.list(`/user_task_lists/${taskList.gid}/tasks`, MY_TASK_FIELDS, taskSchema, OPEN_TASKS))
    .filter((task) => !task.completed)
    .filter((task) => filter.sections.length === 0 || filter.sections.includes(task.assignee_section?.name ?? ''));
  const groups = config.groupBy === 'project' ? projectGroups(tasks) : new Map<string, IssueGroup>();
  const trees = await inParallel(tasks, (task) =>
    issuesOfTree(context, task, config.depth, {
      group: groups.get(projectOf(task)?.gid ?? ''),
      inheritedStatus: task.assignee_section?.name ?? '',
      parentId: undefined,
      filtersChildren: true,
    }),
  );
  return trees.flat();
}

function projectGroups(tasks: AsanaTask[]): Map<string, IssueGroup> {
  const groups = new Map<string, IssueGroup>();
  for (const project of tasks.flatMap((task) => projectOf(task) ?? [])) {
    if (!groups.has(project.gid)) {
      groups.set(project.gid, { key: project.gid, title: project.name, url: project.permalink_url, open: true, rank: groups.size });
    }
  }
  return groups;
}

function projectOf(task: AsanaTask): AsanaTask['projects'][number] | undefined {
  return task.projects[0] ?? task.parent?.projects[0] ?? task.parent?.parent?.projects[0];
}
