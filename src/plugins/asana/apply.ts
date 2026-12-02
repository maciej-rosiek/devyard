import { ASSIGN_TO_ME } from '../../domain/work.ts';
import type { PullRequestReport } from '../../domain/work.ts';
import type { SourceFacts } from '../../ports/source.ts';
import { markdownToAsanaHtml } from './markdown-to-html.ts';
import type { AsanaRest } from './rest.ts';
import { sectionSchema, storySchema, taskSchema, userSchema } from './schemas.ts';
import type { AsanaSourceConfig, AsanaTask } from './schemas.ts';
import { fieldNamed } from './task-fields.ts';
import { nameWithKey } from './task-names.ts';

const APPLY_FIELDS = [
  'name',
  'custom_fields.name',
  'custom_fields.enum_value.name',
  'custom_fields.enum_options.name',
  'custom_fields.enum_options.enabled',
  'custom_fields.number_value',
  'assignee.email',
  'memberships.project.gid',
  'memberships.section.name',
];

export async function applyAsana(rest: AsanaRest, config: AsanaSourceConfig, taskGid: string, facts: SourceFacts): Promise<void> {
  const status = facts.status ?? '';
  const assignee = facts.assignee ?? '';
  const comments = facts.pullRequests !== undefined && config.pullRequestComments;
  const changes =
    status !== '' || assignee !== '' || facts.estimateHours !== undefined || facts.title !== undefined || facts.description !== undefined;
  if (!changes && !comments) {
    return;
  }
  const task = await rest.get(`/tasks/${taskGid}`, APPLY_FIELDS, taskSchema);
  const customFields = {
    ...(status !== '' && config.statusField !== '' ? statusFieldChange(task, config.statusField, status) : {}),
    ...(facts.estimateHours !== undefined && config.estimateField !== '' ? estimateFieldChange(task, config.estimateField, facts.estimateHours) : {}),
  };
  const name = facts.title === undefined ? task.name : nameWithKey(facts.title, task.name, config.keyPattern);
  const update = {
    ...(name !== task.name ? { name } : {}),
    ...(facts.description === undefined ? {} : { html_notes: markdownToAsanaHtml(facts.description) }),
    ...(assignee !== '' && !(await isAssignedTo(rest, task, assignee)) ? { assignee } : {}),
    ...(Object.keys(customFields).length > 0 ? { custom_fields: customFields } : {}),
  };
  if (Object.keys(update).length > 0) {
    await rest.put(`/tasks/${taskGid}`, update);
  }
  if (status !== '' && config.statusField === '' && config.project !== '') {
    await moveToSection(rest, config, task, status);
  }
  if (comments) {
    await commentPullRequests(rest, config.pullRequestComment, taskGid, facts.pullRequests ?? []);
  }
}

async function isAssignedTo(rest: AsanaRest, task: AsanaTask, assignee: string): Promise<boolean> {
  if (task.assignee === null) {
    return false;
  }
  if (assignee === ASSIGN_TO_ME) {
    const me = await rest.get('/users/me', [], userSchema);
    return me.gid === task.assignee.gid;
  }
  return task.assignee.gid === assignee || task.assignee.email?.toLowerCase() === assignee.toLowerCase();
}

function statusFieldChange(task: AsanaTask, fieldName: string, status: string): Record<string, string> {
  const field = fieldNamed(task, fieldName);
  if (!field) {
    throw new Error(`the Asana task ${task.gid} has no field "${fieldName}"`);
  }
  if (field.enum_value?.name.toLowerCase() === status.toLowerCase()) {
    return {};
  }
  const option = (field.enum_options ?? []).find((candidate) => candidate.name.toLowerCase() === status.toLowerCase());
  if (!option) {
    throw new Error(`the Asana field "${fieldName}" has no option "${status}"`);
  }
  return { [field.gid]: option.gid };
}

function estimateFieldChange(task: AsanaTask, fieldName: string, hours: number): Record<string, number> {
  const field = fieldNamed(task, fieldName);
  if (!field) {
    throw new Error(`the Asana task ${task.gid} has no field "${fieldName}"`);
  }
  return field.number_value === hours ? {} : { [field.gid]: hours };
}

async function moveToSection(rest: AsanaRest, config: AsanaSourceConfig, task: AsanaTask, status: string): Promise<void> {
  const current = task.memberships.find((membership) => membership.project?.gid === config.project)?.section?.name ?? '';
  if (current.toLowerCase() === status.toLowerCase()) {
    return;
  }
  const sections = await rest.list(`/projects/${config.project}/sections`, ['name'], sectionSchema);
  const section = sections.find((candidate) => candidate.name.toLowerCase() === status.toLowerCase());
  if (!section) {
    throw new Error(`the Asana project ${config.project} has no section "${status}"`);
  }
  await rest.post(`/sections/${section.gid}/addTask`, { task: task.gid });
}

async function commentPullRequests(rest: AsanaRest, template: string, taskGid: string, pullRequests: PullRequestReport[]): Promise<void> {
  const stories = await rest.list(`/tasks/${taskGid}/stories`, ['text', 'resource_subtype'], storySchema);
  const comments = stories.filter((story) => story.resource_subtype === 'comment_added').map((story) => story.text);
  for (const pullRequest of pullRequests) {
    const story = storyOf(template, pullRequest);
    if (story && !comments.some((comment) => comment.includes(pullRequest.url))) {
      await rest.post(`/tasks/${taskGid}/stories`, story);
    }
  }
}

function storyOf(template: string, { url, title, comment }: PullRequestReport): { html_text: string } | { text: string } | undefined {
  if (comment !== '') {
    return { html_text: markdownToAsanaHtml(comment.includes(url) ? comment : `${comment}\n\n${url}`) };
  }
  if (template !== '') {
    return { text: template.replaceAll('{url}', url).replaceAll('{title}', title) };
  }
  return undefined;
}
