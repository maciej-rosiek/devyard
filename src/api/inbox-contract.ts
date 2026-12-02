import type { InboxState, IssueGroup, IssueOwner, SourceComment, SourceUpdateAnswer } from '../domain/work.ts';
import type { SourceUpdatePreview } from './contract.ts';

export interface InboxEntryView {
  id: string;
  sourceKind: string;
  sourceName: string;
  watchName: string | null;
  externalId: string;
  url: string;
  title: string;
  body: string;
  comments: SourceComment[];
  startUpdate: SourceUpdatePreview | null;
  sourceStatus: string;
  laneId: string;
  sourceUpdatedAt: string | null;
  properties: Record<string, unknown>;
  issueKey: string | null;
  parentId: string | null;
  group: IssueGroup | null;
  owner: IssueOwner | null;
  state: InboxState;
  itemKey: string | null;
  acceptedChildren: number;
  ancestorOwnedByYou: boolean;
  seenAt: string;
  readAt: string | null;
  updatedAt: string;
}

export interface InboxLane {
  id: string;
  title: string;
  url: string;
  open: boolean;
}

export interface InboxResponse {
  entries: InboxEntryView[];
  lanes: InboxLane[];
  hiddenStatuses: string[];
  refreshedAt: string | null;
}

export interface AcceptRequest {
  workflow: string;
  withChildren?: boolean;
  sourceUpdate?: SourceUpdateAnswer;
}

export interface AcceptSeveralRequest {
  entries: string[];
  workflow: string;
}
