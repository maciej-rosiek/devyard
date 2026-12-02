import type { AttachmentService } from '../attachments/index.ts';
import type { OAuthMcpServer } from '../domain/agent-tools.ts';
import type { ProviderLoginState } from '../domain/providers.ts';
import type { Step } from '../domain/steps.ts';
import type { AgentChoice, Team, User } from '../domain/tenancy.ts';
import type { InboxEntry, Item, Message, SplitChild, SteerMode } from '../domain/work.ts';
import type { Trigger } from '../domain/triggers.ts';
import type { GuideState, ReviewGuideView } from '../domain/review-guide.ts';
import type { ReviewScope } from '../domain/review-scopes.ts';
import type { StatusLanes } from '../ports/source.ts';
import type { MockBoard } from '../design-mocks/index.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { LiveConversation } from '../workflow/index.ts';
import type { EventBus } from '../ports/source.ts';
import type { Store } from '../ports/store.ts';
import type { AcceptOptions } from '../sources/index.ts';
import type { PromptTuningService } from '../prompt-tuning/index.ts';
import type { QueuedScores, StepsScoreRequest } from '../scoring/index.ts';
import type { Authenticator } from './auth.ts';
import type {
  ActionRequest,
  CheckoutChangesView,
  ChatView,
  CreateItemRequest,
  LiveView,
  RepositoryLinkView,
  SettingsRequest,
  SettingsResponse,
} from './contract.ts';

interface WorkflowCatalog {
  workflowsOf(team: Team): Promise<Workflow[]>;
}

export interface ItemCommands {
  create(team: Team, userId: string, request: CreateItemRequest): Promise<Item>;
  act(team: Team, item: Item, userId: string, action: string, request: ActionRequest): Promise<void>;
  say(team: Team, item: Item, userId: string, text: string, attachmentIds: string[]): Promise<Message>;
  steer(team: Team, item: Item, userId: string, request: { text: string; mode: SteerMode; attachmentIds: string[] }): Promise<Message>;
  cancelSteer(team: Team, item: Item, messageId: string): Promise<void>;
  stopStep(team: Team, item: Item): boolean;
  talk(team: Team, item: Item, userId: string, text: string, attachmentIds: string[]): Promise<Message>;
  stopTurn(team: Team, item: Item): Promise<boolean>;
  conversation(team: Team, item: Item): Promise<LiveConversation | null>;
  closeSession(team: Team, item: Item): Promise<void>;
  split(team: Team, item: Item, userId: string, comment: string): Promise<Item>;
  approveSplit(team: Team, item: Item, userId: string, children: SplitChild[]): Promise<Item>;
  discardSplit(team: Team, item: Item): Promise<Item>;
  merge(team: Team, items: Item[], into: Item, userId: string, comment: string): Promise<Item>;
}

export interface InboxCommands {
  refresh(team: Team): Promise<void>;
  accept(team: Team, entry: InboxEntry, workflow: string, userId: string, options: AcceptOptions): Promise<Item>;
  acceptSeveral(team: Team, entries: InboxEntry[], workflow: string, userId: string): Promise<Item[]>;
  dismiss(team: Team, entry: InboxEntry): Promise<void>;
  restore(team: Team, entry: InboxEntry): Promise<void>;
  read(team: Team, entry: InboxEntry): Promise<void>;
  lanes(team: Team): Promise<StatusLanes>;
}

interface ChatCommands {
  view(team: Team, scope: string): Promise<ChatView>;
  say(team: Team, scope: string, user: User, text: string, attachmentIds: string[]): Promise<void>;
  stop(team: Team, scope: string): Promise<boolean>;
  close(team: Team, scope: string): Promise<void>;
}

export interface WorkspaceInspector {
  live(team: Team, item: Item, step: Step): Promise<LiveView>;
  scopes(team: Team, item: Item): Promise<ReviewScope[]>;
  changes(item: Item, scope: ReviewScope): Promise<CheckoutChangesView[]>;
  diff(item: Item, scope: ReviewScope, repository: string, path: string): Promise<string>;
  repositoryFile(item: Item, path: string): Promise<string | undefined>;
  links(team: Team, item: Item): Promise<RepositoryLinkView[]>;
  itemDocFiles(team: Team, item: Item): string[];
  itemDocFile(team: Team, item: Item, path: string): string | undefined;
  mockBoards(item: Item): MockBoard[];
  mockFile(item: Item, path: string): string | undefined;
}

export interface WorktreeCommands {
  archived(team: Team, item: Item): Promise<void>;
  restore(team: Team, item: Item): Promise<Item>;
  remove(team: Team, item: Item): Promise<Item>;
  sync(team: Team, item: Item, scope: string): Promise<string>;
}

export interface AgentPreferences {
  choiceOf(team: Team): AgentChoice;
  parallelItemsOf(team: Team): number;
  profilesOf(team: Team, developerId: string): Promise<SettingsResponse['profiles']>;
  fallbackOf(team: Team, developerId: string): Promise<SettingsResponse['fallback']>;
  forgetProfiles(): void;
  change(team: Team, request: SettingsRequest): void;
}

export interface ProviderLogins {
  start(providerId: string, developerId: string, domain: string): Promise<ProviderLoginState>;
  stateOf(providerId: string, developerId: string): ProviderLoginState;
}

export interface McpServerLogins {
  start(server: OAuthMcpServer, developerId: string): Promise<ProviderLoginState>;
  stateOf(server: OAuthMcpServer, developerId: string): ProviderLoginState;
  isLoggedIn(server: OAuthMcpServer, developerId: string): boolean;
}

export type WebhookReply =
  | { kind: 'not-found' }
  | { kind: 'unauthorized' }
  | { kind: 'ignored' }
  | { kind: 'duplicate'; itemKey: string }
  | { kind: 'created'; itemKey: string };

export interface TriggerCommands {
  triggersOf(team: Team): Promise<(Trigger & { reachable: boolean })[]>;
  receive(team: Team, triggerId: string, secret: string, body: Record<string, unknown>): Promise<WebhookReply>;
}

export interface ReviewGuideCommands {
  view(team: Team, item: Item, scope: string): Promise<ReviewGuideView>;
  status(team: Team, item: Item, scope: string): Promise<{ state: GuideState; outdated: boolean }>;
  request(team: Team, item: Item, scope: string): Promise<ReviewGuideView>;
}

export interface ScoreCommands {
  requestSteps(request: StepsScoreRequest): Promise<QueuedScores>;
}

interface LiveWork {
  isWorkingOn(itemId: string): boolean;
  isRunningAgent(itemId: string): boolean;
}

export interface ApiDeps {
  store: Store;
  bus: EventBus;
  authenticator: Authenticator;
  workflows: WorkflowCatalog;
  items: ItemCommands;
  attachments: AttachmentService;
  inbox: InboxCommands;
  chats: ChatCommands;
  inspector: WorkspaceInspector;
  preferences: AgentPreferences;
  providerLogins: ProviderLogins;
  mcpServerLogins: McpServerLogins;
  liveWork: LiveWork;
  triggers: TriggerCommands;
  promptTuning: PromptTuningService;
  scoring: ScoreCommands;
  reviewGuides: ReviewGuideCommands;
  worktrees: WorktreeCommands;
}
