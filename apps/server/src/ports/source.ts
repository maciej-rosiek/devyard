import type { ArchiveKind, IssueGroup, IssueOwner, PullRequestReport, Source, SourceComment, Watch } from '../domain/work.ts';

export type { IssueGroup, IssueOwner } from '../domain/work.ts';

export interface SourceIssue {
  externalId: string;
  url: string;
  title: string;
  body: string;
  sourceStatus: string;
  sourceUpdatedAt: string | null;
  properties: Record<string, unknown>;
  key?: string;
  parentId?: string;
  group?: IssueGroup;
  owner?: IssueOwner;
  comments?: SourceComment[];
}

export interface SourceFacts {
  status?: string;
  assignee?: string;
  archived?: ArchiveKind;
  title?: string;
  description?: string;
  estimateHours?: number;
  pullRequests?: PullRequestReport[];
}

export interface StatusLanes {
  order: string[];
  open: string[];
  hidden?: string[];
}

export interface SourceAdapter {
  kind: string;
  poll(source: Source, watch: Watch): Promise<SourceIssue[]>;
  get(source: Source, externalId: string): Promise<SourceIssue | undefined>;
  apply(source: Source, externalId: string, facts: SourceFacts): Promise<void>;
  archiveStatus(source: Source, kind: ArchiveKind): string;
  promptValues(sourcesOfKind: Source[]): Record<string, string>;
  lanes(source: Source): StatusLanes;
  statuses?(source: Source): Promise<string[]>;
}

export interface EventBus {
  publish(teamId: string): void;
  subscribe(listener: (teamId: string) => void): () => void;
}
