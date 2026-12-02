import type { PullRequestReport, SourceUpdateAnswer } from './work.ts';

export const ITEM_FIELDS = ['title', 'description', 'repositories'] as const;

export type ItemField = (typeof ITEM_FIELDS)[number];

export type FactoryEvent =
  | { type: 'item.created'; itemId: string }
  | { type: 'item.moved'; itemId: string; from: string; to: string; note: string; sourceUpdate?: SourceUpdateAnswer }
  | { type: 'item.changed'; itemId: string; fields?: ItemField[] }
  | { type: 'item.archived'; itemId: string; sourceUpdate?: SourceUpdateAnswer }
  | { type: 'item.reported'; itemId: string; estimateHours: number | null; pullRequests: PullRequestReport[] }
  | { type: 'item.sourceStatusPicked'; itemId: string; status: string }
  | { type: 'item.sourceUpdateApproved'; itemId: string; status: string; assignee: string }
  | { type: 'message.posted'; itemId: string; messageId: string }
  | { type: 'step.started'; itemId: string; stepId: string }
  | { type: 'step.output'; itemId: string; stepId: string }
  | { type: 'step.finished'; itemId: string; stepId: string }
  | { type: 'step.stalled'; itemId: string; stepId: string; quietMinutes: number }
  | { type: 'score.changed'; itemId: string; stepId: string }
  | { type: 'guide.changed'; itemId: string }
  | { type: 'prompts.changed' }
  | { type: 'inbox.changed'; entryId: string }
  | { type: 'settings.changed' }
  | { type: 'chat.changed'; scope: string };

export interface StoredEvent {
  id: number;
  teamId: string;
  event: FactoryEvent;
  createdAt: string;
}
