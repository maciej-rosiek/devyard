import type { IssueOwner } from '../../ports/source.ts';
import type { AsanaCustomField, AsanaTask } from './schemas.ts';

export const TASK_FIELDS = [
  'name',
  'permalink_url',
  'modified_at',
  'completed',
  'assignee.name',
  'custom_fields.name',
  'custom_fields.resource_subtype',
  'custom_fields.display_value',
  'custom_fields.enum_value.name',
  'custom_fields.number_value',
  'custom_fields.people_value.gid',
];

export function fieldNamed(task: AsanaTask, name: string): AsanaCustomField | undefined {
  return name === '' ? undefined : task.custom_fields.find((field) => field.name.toLowerCase() === name.toLowerCase());
}

export function displayOf(field: AsanaCustomField | undefined): string {
  return field?.enum_value?.name ?? field?.display_value ?? '';
}

export function ownerOf(task: AsanaTask, userGid: string): IssueOwner {
  if (task.assignee === null) {
    return 'none';
  }
  return task.assignee.gid === userGid ? 'you' : 'other';
}

export function isOwnedBy(task: AsanaTask, userGid: string, ownerFields: string[]): boolean {
  return (
    task.assignee?.gid === userGid ||
    ownerFields.some((name) => (fieldNamed(task, name)?.people_value ?? []).some((person) => person.gid === userGid))
  );
}

export function groupOwnerOf(task: AsanaTask, userGid: string, ownerFields: string[]): IssueOwner {
  if (isOwnedBy(task, userGid, ownerFields)) {
    return 'you';
  }
  const hasOwner = task.assignee !== null || ownerFields.some((name) => (fieldNamed(task, name)?.people_value ?? []).length > 0);
  return hasOwner ? 'other' : 'none';
}

export function shownProperties(task: AsanaTask, shownFields: string[]): Record<string, unknown> {
  const shown: [string, string][] = [
    ['assignee', task.assignee?.name ?? ''],
    ...shownFields.map((name): [string, string] => [name, displayOf(fieldNamed(task, name))]),
  ];
  return Object.fromEntries(shown.filter(([, value]) => value !== ''));
}
