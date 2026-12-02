import { z } from 'zod';
import type { PullRequestStatus, ReviewDecision } from '../domain/pull-requests.ts';
import type { FailureClass, GateResult, Question, StepState } from '../domain/steps.ts';
import type { Role } from '../domain/tenancy.ts';
import type {
  Archived,
  ArchiveKind,
  Author,
  CoveredIssue,
  DecisionCounts,
  ProposedSplit,
  SourceComment,
  SourceUpdateAnswer,
  SplitChild,
  Steer,
  SteerMode,
} from '../domain/work.ts';
import type { Lane, PersonAction, Phase } from '../domain/workflow.ts';
import type { ScoreView } from './score-contract.ts';

export type { ChatProposal, ChatView } from '../domain/chat.ts';
export type { ActionRequest } from '../domain/work.ts';
export type { GuideBlockView, GuideLayerView, ReviewGuideView } from '../domain/review-guide.ts';
export type { CheckoutSync } from '../domain/review-scopes.ts';
export type { ChangesView, CheckoutChangesView, ReviewScopeView, ScopeRequest, SyncResponse } from './review-contract.ts';
export type { ConversationView, TurnView } from './conversation-contract.ts';

const TEAM = '/api/orgs/:org/teams/:team';

export const ROUTES = {
  me: 'GET /api/me',
  events: 'GET /api/events',
  board: `GET ${TEAM}/board`,
  createItem: `POST ${TEAM}/items`,
  item: `GET ${TEAM}/items/:key`,
  live: `GET ${TEAM}/items/:key/live`,
  changes: `GET ${TEAM}/items/:key/changes?scope=`,
  diff: `GET ${TEAM}/items/:key/diff?scope=&repository=&path=`,
  guide: `GET ${TEAM}/items/:key/guide?scope=`,
  requestGuide: `POST ${TEAM}/items/:key/guide`,
  syncWorktree: `POST ${TEAM}/items/:key/sync`,
  file: `GET ${TEAM}/items/:key/files/*`,
  action: `POST ${TEAM}/items/:key/actions/:action`,
  message: `POST ${TEAM}/items/:key/messages`,
  steer: `POST ${TEAM}/items/:key/steers`,
  cancelSteer: `POST ${TEAM}/items/:key/steers/:message/cancel`,
  stopStep: `POST ${TEAM}/items/:key/stop`,
  conversation: `GET ${TEAM}/items/:key/conversation`,
  talk: `POST ${TEAM}/items/:key/conversation`,
  stopTurn: `POST ${TEAM}/items/:key/conversation/stop`,
  archive: `POST ${TEAM}/items/:key/archive`,
  restore: `POST ${TEAM}/items/:key/restore`,
  removeWorktree: `POST ${TEAM}/items/:key/worktree/remove`,
  sourceStatuses: `GET ${TEAM}/items/:key/source-statuses`,
  sourceStatus: `POST ${TEAM}/items/:key/source-status`,
  sourceUpdate: `POST ${TEAM}/items/:key/source-update`,
  split: `POST ${TEAM}/items/:key/split`,
  approveSplit: `POST ${TEAM}/items/:key/split/approve`,
  discardSplit: `POST ${TEAM}/items/:key/split/discard`,
  merge: `POST ${TEAM}/items/merge`,
  inbox: `GET ${TEAM}/inbox?state=new|accepted|dismissed`,
  refreshInbox: `POST ${TEAM}/inbox/refresh`,
  accept: `POST ${TEAM}/inbox/:entry/accept`,
  acceptSeveral: `POST ${TEAM}/inbox/accept`,
  dismiss: `POST ${TEAM}/inbox/:entry/dismiss`,
  restoreInboxEntry: `POST ${TEAM}/inbox/:entry/restore`,
  readInboxEntry: `POST ${TEAM}/inbox/:entry/read`,
  analytics: `GET ${TEAM}/analytics?range=1d|7d|30d|90d`,
  runs: `GET ${TEAM}/runs?state=&kind=&item=&q=&prompt=&maxScore=&unscored=&cursor=&limit=`,
  scoreRuns: `POST ${TEAM}/runs/score`,
  scores: `GET ${TEAM}/scores`,
  prompts: `GET ${TEAM}/prompts`,
  tunePrompt: `POST ${TEAM}/prompts/tune`,
  applyProposal: `POST ${TEAM}/prompts/proposals/:proposal/apply`,
  rejectProposal: `POST ${TEAM}/prompts/proposals/:proposal/reject`,
  settings: `GET ${TEAM}/settings`,
  changeSettings: `PUT ${TEAM}/settings`,
  providerLogin: `GET ${TEAM}/providers/:provider/login`,
  mcpServerLogin: `GET ${TEAM}/mcp-servers/:server/login`,
  logInToMcpServer: `POST ${TEAM}/mcp-servers/:server/login`,
  logIn: `POST ${TEAM}/providers/:provider/login`,
  chat: `GET ${TEAM}/chats/:scope`,
  say: `POST ${TEAM}/chats/:scope`,
  stopChat: `POST ${TEAM}/chats/:scope/stop`,
  upload: `POST ${TEAM}/attachments`,
  activity: `GET ${TEAM}/activity`,
  readActivity: `POST ${TEAM}/activity/read`,
  attachment: `GET ${TEAM}/attachments/:attachment`,
} as const;

export interface TeamRef {
  organization: string;
  team: string;
}

export interface MeResponse {
  user: { id: string; email: string; name: string };
  authMode: 'off' | 'oidc';
  teams: { organization: string; organizationName: string; team: string; teamName: string; role: Role }[];
}

export interface UsageTotals {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  durationMs: number;
  steps: number;
  failedSteps: number;
  unreportedSteps: number;
}

export interface PhaseSummary {
  id: string;
  title: string;
  kind: Phase['kind'];
  lane: Lane;
}

export interface WorkflowSummary {
  name: string;
  title: string;
  description: string;
  phases: PhaseSummary[];
  splits: boolean;
  merges: boolean;
}

export interface SplitChildView {
  key: string;
  title: string;
  phaseTitle: string;
  finished: boolean;
}

export interface ItemCard {
  key: string;
  title: string;
  workflow: string;
  phase: string;
  phaseTitle: string;
  lane: Lane;
  repositories: string[];
  sourceUrl: string;
  trigger: string | null;
  activeStep: { name: string; startedAt: string; agent: string } | null;
  reviewPoints: number;
  decisions: DecisionCounts;
  gate: 'passed' | 'failed' | 'none';
  pullRequestStatus: PullRequestStatus | null;
  pullRequests: PullRequestStatusView[];
  sourceUpdate: SourceUpdateView | null;
  splitInto: { total: number; finished: number } | null;
  splitFrom: string | null;
  costUsd: number;
  archived: Archived | null;
  updatedAt: string;
}

export interface PullRequestStatusView {
  url: string;
  repository: string;
  number: number;
  title: string;
  state: 'open' | 'draft' | 'merged' | 'closed';
  status: PullRequestStatus;
  failedChecks: string[];
  reviewDecision: ReviewDecision;
  observedAt: string;
}

export interface BoardResponse {
  workflows: WorkflowSummary[];
  items: ItemCard[];
}

export interface StepView {
  id: string;
  name: string;
  phase: string;
  kind: 'agent' | 'command';
  round: number;
  agent: string;
  model: string;
  effort: string;
  state: StepState;
  outcome: string;
  failure: FailureClass | null;
  summary: string[];
  reviewPoints: string[];
  gate: GateResult[];
  startedAt: string;
  endedAt: string | null;
  files: string[];
  promptFile: string;
  scorable: boolean;
  scores: ScoreView[];
  usage: UsageTotals & { models: { model: string; costUsd: number; inputTokens: number; outputTokens: number }[] };
}

export interface AttachmentView {
  id: string;
  name: string;
  mediaType: string;
  size: number;
  url: string;
}

export interface MessageView {
  id: string;
  author: Author;
  userName: string | null;
  body: string;
  steer: Steer | null;
  attachments: AttachmentView[];
  createdAt: string;
}

export interface RepositoryLinkView {
  repository: string;
  branchUrl: string;
  pullRequestUrl: string;
  pullRequestLabel: string;
  pullRequestTitle: string;
}

export interface ItemDetail {
  key: string;
  title: string;
  description: string;
  workflow: WorkflowSummary;
  phase: PhaseSummary & {
    form: 'none' | 'questions' | 'session' | 'spec-review' | 'code-review';
    actions: PersonAction[];
  };
  failedPhase: { id: string; title: string } | null;
  repositories: string[];
  branch: string;
  worktreeDir: string;
  worktreeKeptBecause: string;
  source: { kind: string; name: string; externalId: string; url: string; status: string; comments: SourceComment[] } | null;
  sourceUpdate: SourceUpdateView | null;
  sourceUpdatePreviews: SourceUpdatePreviews;
  proposedSplit: ProposedSplit | null;
  splitInto: SplitChildView[];
  splitFrom: { key: string; title: string } | null;
  trigger: string | null;
  coveredIssues: CoveredIssue[];
  takenOver: TakenOverPullRequestView[];
  agentRunning: boolean;
  pullRequestStatus: PullRequestStatus | null;
  pullRequests: PullRequestStatusView[];
  note: string;
  decisions: DecisionCounts;
  archived: Archived | null;
  questions: Question[];
  reviewPoints: { step: string; text: string; fromReviewer: boolean }[];
  evidence: { name: string; url: string; kind: 'image' | 'video' }[];
  mockBoards: { name: string; url: string }[];
  steps: StepView[];
  messages: MessageView[];
  attachments: AttachmentView[];
  links: RepositoryLinkView[];
  usage: UsageTotals;
  itemDocFiles?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LiveView {
  stepName: string;
  agent: string;
  startedAt: string;
  lastOutputAt: string | null;
  activity: string[];
  changedFiles: string[];
}

export interface ChangedFileView {
  path: string;
  status: string;
  added: number;
  removed: number;
}

export interface CreateItemRequest {
  title: string;
  description: string;
  repositories: string[];
  workflow: string;
  attachments?: string[];
}

export interface SourceStatusesResponse {
  statuses: string[];
}

export interface SourceStatusRequest {
  status: string;
}

export interface SourceUpdatePreview {
  moment: string;
  sourceName: string;
  status: string;
  assignee: string;
  assignsToMe: boolean;
}

export interface SourceUpdateView extends SourceUpdatePreview {
  proposedAt: string;
}

export interface SourceUpdatePreviews {
  actions: Record<string, SourceUpdatePreview>;
  settled: SourceUpdatePreview | null;
  dropped: SourceUpdatePreview | null;
}

export interface SourceUpdateRequest {
  apply: boolean;
}

export interface SplitRequest {
  comment: string;
}

export interface ApproveSplitRequest {
  children: SplitChild[];
}

export interface MergeRequest {
  keys: string[];
  into: string;
  comment: string;
}

export interface MessageRequest {
  text: string;
  attachments?: string[];
}

export interface SteerRequest {
  text: string;
  mode: SteerMode;
  attachments?: string[];
}

export interface ArchiveRequest {
  kind: ArchiveKind;
  note: string;
  sourceUpdate?: SourceUpdateAnswer;
  attachments?: string[];
}

export interface TakenOverPullRequestView {
  repository: string;
  number: number;
  url: string;
  title: string;
  branch: string;
  stackedOn: number | null;
}

export const SERVER_EVENT = 'change';

export const serverEventSchema = z.object({
  team: z.object({ organization: z.string(), team: z.string() }),
  lastEventId: z.number(),
});

export type ServerEvent = z.infer<typeof serverEventSchema>;

export * from './inbox-contract.ts';
export * from './run-contract.ts';
export * from './team-contract.ts';
