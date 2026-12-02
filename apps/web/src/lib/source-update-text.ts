import type { SourceUpdatePreview } from '@devyard/server/api/contract.ts';

function changesOf(update: SourceUpdatePreview): string[] {
  const assignee = update.assignsToMe ? 'you' : update.assignee;
  return [update.status === '' ? '' : `set the status to "${update.status}"`, assignee === '' ? '' : `assign it to ${assignee}`].filter(
    (change) => change !== '',
  );
}

export function sourceUpdateQuestion(update: SourceUpdatePreview): string {
  const changes = changesOf(update);
  return changes.length === 0 ? `Update ${update.sourceName}?` : `Update ${update.sourceName}: ${changes.join(' and ')}?`;
}

export function sourceUpdateChanges(update: SourceUpdatePreview): string {
  const changes = changesOf(update);
  return changes.length === 0 ? `update the issue in ${update.sourceName}` : changes.join(' and ');
}

export function sourceUpdateConfirmation(update: SourceUpdatePreview): string {
  const changes = changesOf(update);
  return changes.length === 0 ? `Also update the issue in ${update.sourceName}?` : `Also update ${update.sourceName}: ${changes.join(' and ')}?`;
}

export function sourceUpdateMoment(moment: string): string {
  if (moment === 'start') return 'You took the issue from the inbox.';
  if (moment === 'done') return 'The item is done.';
  if (moment === 'settled') return 'The item is settled.';
  if (moment === 'dropped') return 'The item is dropped.';
  return `The item entered ${moment}.`;
}
