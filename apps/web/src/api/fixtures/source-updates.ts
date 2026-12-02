import type { ItemDetail, SourceUpdatePreview, SourceUpdatePreviews } from '@devyard/server/api/contract.ts';
import type { SourceUpdateAnswer } from '@devyard/server/domain/work.ts';
import { ME } from './team.ts';

export const NO_PREVIEWS: SourceUpdatePreviews = { actions: {}, settled: null, dropped: null };

export function startPreviewOf(sourceName: string): SourceUpdatePreview {
  return { moment: 'start', sourceName, status: 'In Progress', assignee: ME.user.email, assignsToMe: true };
}

export function linearPreview(moment: string, status: string, assignee = ''): SourceUpdatePreview {
  return { moment, sourceName: 'Linear', status, assignee, assignsToMe: false };
}

function withSourceStatus(item: ItemDetail, status: string): ItemDetail {
  return item.source && status !== '' ? { ...item, source: { ...item.source, status } } : item;
}

export function answeredSourceUpdate(item: ItemDetail, apply: boolean): ItemDetail {
  const answered = { ...item, sourceUpdate: null };
  return apply ? withSourceStatus(answered, item.sourceUpdate?.status ?? '') : answered;
}

export function withSourceAnswer(
  item: ItemDetail,
  preview: SourceUpdatePreview | null | undefined,
  answer: SourceUpdateAnswer | undefined,
): ItemDetail {
  if (!preview || answer === 'skip') return item;
  if (answer === 'apply') return withSourceStatus(item, preview.status);
  return { ...item, sourceUpdate: { ...preview, proposedAt: new Date().toISOString() } };
}
