import type { Notification, ReadableNotification } from '../domain/notifications.ts';
import type { Attachment } from '../domain/attachments.ts';
import type { FactoryEvent, StoredEvent } from '../domain/events.ts';
import type { PromptProposal } from '../domain/prompt-tuning.ts';
import type { Score } from '../domain/scores.ts';
import type { AgentProcess, Step, Usage } from '../domain/steps.ts';
import type { Membership, Organization, Team, User } from '../domain/tenancy.ts';
import type { SeededTrigger, Trigger, TriggerState } from '../domain/triggers.ts';
import type { InboxEntry, InboxState, Item, Message, Source, Steer, SteerState, Watch, SourceComment, SourceUpdateAnswer } from '../domain/work.ts';

export type NewItem = Omit<Item, 'id' | 'createdAt' | 'updatedAt'>;

export type ItemChanges = Partial<Omit<Item, 'id' | 'teamId' | 'key' | 'createdAt' | 'updatedAt'>>;

export interface UsageQuery {
  teamId: string;
  from: string;
  to: string;
}

export interface UsageBucket {
  day: string;
  runtime: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  steps: number;
  failedSteps: number;
  durationMs: number;
  unreportedSteps: number;
}

export interface TenancyRepository {
  upsertOrganization(organization: Organization): Promise<void>;
  upsertTeam(team: Team): Promise<void>;
  upsertUser(user: User): Promise<void>;
  setMembership(membership: Membership): Promise<void>;
  organizationsOf(userId: string): Promise<Organization[]>;
  teamsOf(userId: string): Promise<Team[]>;
  teamBySlug(organizationSlug: string, teamSlug: string): Promise<Team | undefined>;
  organization(organizationId: string): Promise<Organization | undefined>;
  team(teamId: string): Promise<Team | undefined>;
  allTeams(): Promise<Team[]>;
  roleIn(userId: string, team: Team): Promise<Membership['role'] | undefined>;
}

export interface WorkRepository {
  createItem(item: NewItem): Promise<Item>;
  item(itemId: string): Promise<Item | undefined>;
  itemByKey(teamId: string, key: string): Promise<Item | undefined>;
  items(teamId: string, options: { archived: boolean }): Promise<Item[]>;
  activeItemsOfAllTeams(): Promise<Item[]>;
  changeItem(itemId: string, changes: ItemChanges, event: FactoryEvent | null): Promise<Item>;
  moveItem(itemId: string, to: string, note: string, sourceUpdate?: SourceUpdateAnswer): Promise<Item>;
  postMessage(message: Omit<Message, 'id' | 'createdAt' | 'steer'> & { createdAt?: string; steer?: Steer }): Promise<Message>;
  setSteerState(messageIds: string[], state: SteerState): Promise<void>;
  messages(itemId: string): Promise<Message[]>;
}

export interface StepRepository {
  startStep(step: Omit<Step, 'id'>): Promise<Step>;
  finishStep(stepId: string, changes: Partial<Omit<Step, 'id' | 'itemId' | 'teamId'>>): Promise<Step>;
  touchStep(stepId: string, lastOutputAt: string): Promise<void>;
  announceOutput(stepId: string, lastOutputAt: string): Promise<void>;
  recordProcess(stepId: string, process: AgentProcess): Promise<void>;
  recordSteers(stepId: string, steeredBy: string[]): Promise<void>;
  steps(itemId: string): Promise<Step[]>;
  runningSteps(teamId: string): Promise<Step[]>;
  teamSteps(teamId: string): Promise<Step[]>;
  usageOfTeam(teamId: string): Promise<Usage[]>;
  recordUsage(usage: Omit<Usage, 'id' | 'createdAt'>[]): Promise<void>;
  usageOfItem(itemId: string): Promise<Usage[]>;
  usageBuckets(query: UsageQuery): Promise<UsageBucket[]>;
  failedSteps(query: UsageQuery): Promise<Step[]>;
}

export interface IntakeRepository {
  upsertSource(source: Source, position?: number): Promise<void>;
  sources(teamId: string): Promise<Source[]>;
  source(sourceId: string): Promise<Source | undefined>;
  upsertWatch(watch: Watch): Promise<void>;
  watches(teamId: string): Promise<Watch[]>;
  allEnabledWatches(): Promise<Watch[]>;
  markPolled(watchId: string, at: string): Promise<void>;
  upsertInboxEntry(entry: Omit<InboxEntry, 'id' | 'comments' | 'state' | 'itemId' | 'seenAt' | 'readAt' | 'updatedAt'>): Promise<InboxEntry>;
  saveInboxRead(entryId: string, body: string, comments: SourceComment[], readAt: string): Promise<InboxEntry>;
  inbox(teamId: string, states: InboxState[]): Promise<InboxEntry[]>;
  inboxEntry(entryId: string): Promise<InboxEntry | undefined>;
  setInboxState(entryId: string, state: InboxState, itemId: string | null): Promise<InboxEntry>;
}

export interface TriggerRepository {
  upsertTrigger(trigger: SeededTrigger): Promise<void>;
  triggers(teamId: string): Promise<Trigger[]>;
  allTriggers(): Promise<Trigger[]>;
  trigger(triggerId: string): Promise<Trigger | undefined>;
  saveTriggerState(triggerId: string, state: TriggerState): Promise<void>;
}

export interface EventRepository {
  eventsAfter(afterId: number, limit: number): Promise<StoredEvent[]>;
  unhandledEvents(listener: string, limit: number): Promise<StoredEvent[]>;
  markHandled(listener: string, eventId: number): Promise<void>;
  lastEventId(): Promise<number>;
}

export type ScoreChanges = Partial<
  Pick<
    Score,
    | 'state'
    | 'score'
    | 'criteria'
    | 'summary'
    | 'promptIssues'
    | 'agent'
    | 'scorerModel'
    | 'inputTokens'
    | 'outputTokens'
    | 'costUsd'
    | 'durationMs'
    | 'error'
    | 'dir'
    | 'startedAt'
    | 'endedAt'
    | 'batchId'
  >
>;

export interface ScoreRepository {
  startScore(score: Omit<Score, 'id'>): Promise<Score>;
  finishScore(scoreId: string, changes: ScoreChanges): Promise<Score>;
  scoresOfTeam(teamId: string): Promise<Score[]>;
  scoresOfItem(itemId: string): Promise<Score[]>;
  failRunningScores(endedAt: string): Promise<void>;
}

export type ProposalChanges = Partial<Pick<PromptProposal, 'state' | 'pullRequestUrl' | 'note' | 'updatedAt'>>;

export interface PromptProposalRepository {
  addProposal(proposal: Omit<PromptProposal, 'id'>): Promise<PromptProposal>;
  changeProposal(proposalId: string, changes: ProposalChanges): Promise<PromptProposal>;
  proposal(proposalId: string): Promise<PromptProposal | undefined>;
  proposals(teamId: string): Promise<PromptProposal[]>;
  lastTuningRun(teamId: string): Promise<string | null>;
  markTuningRun(teamId: string, at: string): Promise<void>;
}

export interface AttachmentLink {
  itemId: string | null;
  messageId: string | null;
  chat: string | null;
  path: string;
}

export interface AttachmentRepository {
  saveAttachment(attachment: Attachment): Promise<void>;
  attachment(attachmentId: string): Promise<Attachment | undefined>;
  attachmentsOfItem(itemId: string): Promise<Attachment[]>;
  linkAttachment(attachmentId: string, link: AttachmentLink): Promise<void>;
  stagedBefore(before: string): Promise<Attachment[]>;
  deleteAttachment(attachmentId: string): Promise<void>;
}

export interface NotificationRepository {
  addNotification(notification: Omit<Notification, 'id'>): Promise<void>;
  notificationsFor(teamId: string, userId: string, limit: number): Promise<ReadableNotification[]>;
  markRead(userId: string, notificationIds: string[]): Promise<void>;
}

export interface LeaseHolder {
  id: string;
  host: string;
  pid: number;
}

export interface Lease {
  holder: LeaseHolder;
  expiresAt: string;
}

export interface LeaseRepository {
  acquire(name: string, holder: LeaseHolder, ttlMs: number, now: Date): Promise<Lease>;
  takeOver(name: string, from: string, holder: LeaseHolder, ttlMs: number, now: Date): Promise<Lease>;
  release(name: string, holderId: string): Promise<void>;
}

export interface Store {
  tenancy: TenancyRepository;
  work: WorkRepository;
  steps: StepRepository;
  intake: IntakeRepository;
  events: EventRepository;
  triggers: TriggerRepository;
  scores: ScoreRepository;
  proposals: PromptProposalRepository;
  attachments: AttachmentRepository;
  notifications: NotificationRepository;
  leases: LeaseRepository;
  appendEvent(teamId: string, event: FactoryEvent): Promise<void>;
  close(): Promise<void>;
}
