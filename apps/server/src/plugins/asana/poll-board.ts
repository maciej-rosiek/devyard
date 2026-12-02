import type { IssueGroup, SourceIssue } from '../../ports/source.ts';
import { projectSchema, sectionSchema, taskSchema } from './schemas.ts';
import type { AsanaWatchFilter } from './schemas.ts';
import { TASK_FIELDS } from './task-fields.ts';
import { inParallel, issuesOfTree, OPEN_TASKS } from './poll-tree.ts';
import type { PollContext } from './poll-tree.ts';

export async function pollBoard(context: PollContext, filter: AsanaWatchFilter): Promise<SourceIssue[]> {
  const { rest, config } = context;
  const sections = await rest.list(`/projects/${config.project}/sections`, ['name'], sectionSchema);
  const named = config.sections.map((name) => {
    const section = sections.find((candidate) => candidate.name === name);
    if (!section) {
      throw new Error(`the Asana project ${config.project} has no section "${name}"`);
    }
    return section;
  });
  const wanted = (named.length > 0 ? named : sections).filter((section) => filter.sections.length === 0 || filter.sections.includes(section.name));
  const projectUrl =
    config.groupBy === 'section' ? (await rest.get(`/projects/${config.project}`, ['permalink_url'], projectSchema)).permalink_url : '';
  const issues: SourceIssue[] = [];
  for (const [rank, section] of wanted.entries()) {
    const tasks = (await rest.list(`/sections/${section.gid}/tasks`, TASK_FIELDS, taskSchema, OPEN_TASKS)).filter((task) => !task.completed);
    const group: IssueGroup | undefined =
      config.groupBy === 'section'
        ? { key: `section:${section.gid}`, title: section.name, url: projectUrl, open: config.openSections.includes(section.name), rank }
        : undefined;
    const place = { group, inheritedStatus: config.statusField === '' ? section.name : '', parentId: undefined, filtersChildren: true };
    const trees = await inParallel(tasks, (task) => issuesOfTree(context, task, config.depth, place));
    issues.push(...trees.flat());
  }
  return issues;
}
