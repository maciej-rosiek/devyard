import { z } from 'zod';
import { ITEM_FIELDS } from '../domain/events.ts';
import type { FactoryEvent } from '../domain/events.ts';
import { FAILURE_CLASSES, STEP_STATES } from '../domain/steps.ts';
import type { AgentProcess, FailureClass, GateResult, Question, StepState } from '../domain/steps.ts';
import { NO_AGENT_TOOLS } from '../domain/agent-tools.ts';
import { PULL_REQUEST_STATES, TRIGGER_KINDS } from '../domain/triggers.ts';
import type { TriggerKind, TriggerState } from '../domain/triggers.ts';
import { promptIssuesSchema, scoreCriteriaSchema, storedScoringSettings } from '../scoring/index.ts';
import { PROPOSAL_STATES } from '../domain/prompt-tuning.ts';
import type { ProposalState } from '../domain/prompt-tuning.ts';
import { storedPromptTuningSettings } from '../prompt-tuning/index.ts';
import { storedReviewGuideSettings } from '../review-guide/index.ts';
import { withWatchedItems } from './legacy-trigger-state.ts';
import { agentToolsSchema } from '../shared/agent-tools.ts';
import { declaredProviderSchema } from '../shared/declared-provider.ts';
import { CONTAINER_NETWORKS, CONTAINER_RUNTIMES, HOST_SANDBOX, NO_ENVIRONMENT, SANDBOX_KINDS } from '../domain/sandbox.ts';
import { NOTIFICATION_KINDS } from '../domain/notifications.ts';
import type { NotificationKind } from '../domain/notifications.ts';
import { MERGEABLE_STATES, REVIEW_DECISIONS } from '../domain/pull-requests.ts';
import type { PullRequestFacts } from '../domain/pull-requests.ts';
import { SCORE_STATES } from '../domain/scores.ts';
import type { ScoreState } from '../domain/scores.ts';
import { ROLES } from '../domain/tenancy.ts';
import type { Role, TeamSettings } from '../domain/tenancy.ts';
import {
  ARCHIVE_KINDS,
  AUTHORS,
  DEFAULT_WRITE_BACK,
  INBOX_STATES,
  ISSUE_OWNERS,
  SOURCE_UPDATE_ANSWERS,
  STEER_MODES,
  STEER_STATES,
} from '../domain/work.ts';
import type {
  Archived,
  Author,
  CoveredIssue,
  DecisionCounts,
  InboxState,
  IssueGroup,
  IssueOwner,
  ItemSplit,
  PendingSourceUpdate,
  ProposedSplit,
  SourceComment,
  SourceReports,
  SourceUpdates,
  SourceWriteBack,
  Steer,
  TakeOver,
} from '../domain/work.ts';

const modelChoice = z.object({ model: z.string(), effort: z.string() }).catch({ model: '', effort: '' });

const teamSettings: z.ZodType<TeamSettings> = z.object({
  workflowDir: z.string(),
  promptRoot: z.string(),
  homeDir: z.string(),
  itemDocsDir: z.string(),
  itemDocsFolder: z.string().default('{itemKey}'),
  itemRecordLine: z.string().default(''),
  codeHost: z.string(),
  branchTemplate: z.string(),
  repositories: z.array(
    z.object({
      name: z.string(),
      cloneUrl: z.string(),
      defaultBranch: z.string(),
      copyFiles: z.array(z.string()).default([]),
      copyFrom: z.string().default(''),
    }),
  ),
  gate: z.array(z.object({ name: z.string(), dir: z.string(), command: z.string() })),
  executor: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('script'),
      root: z.string(),
      create: z.array(z.string()),
      attach: z.array(z.string()),
      prepare: z.array(z.string()),
      remove: z.array(z.string()),
    }),
    z.object({ kind: z.literal('git-worktree'), root: z.string() }),
    z.object({ kind: z.literal('directory'), root: z.string() }),
  ]),
  agents: z.array(
    z.object({
      name: z.string(),
      provider: z.string().catch(''),
      default: modelChoice,
      fast: modelChoice,
      models: z.array(z.string()).catch([]),
      efforts: z.array(z.string()).catch([]),
      declaredProvider: declaredProviderSchema.nullable().catch(null),
      tools: agentToolsSchema.catch(NO_AGENT_TOOLS),
      workerVariables: z.array(z.string()).catch([]),
    }),
  ),
  defaultAgent: z.object({ profile: z.string(), model: z.string(), effort: z.string() }),
  limits: z.object({
    parallelItems: z.number(),
    agentTimeoutMinutes: z.number(),
    quietAfterResultMinutes: z.number().default(5),
    removeWorktreeAfterDays: z.number().default(7),
    stallNoticeMinutes: z.number().default(10),
  }),
  links: z.array(z.object({ label: z.string(), url: z.string() })),
  notifiers: z
    .array(z.object({ id: z.string(), kind: z.string(), kinds: z.array(z.enum(NOTIFICATION_KINDS)), config: z.record(z.string(), z.unknown()) }))
    .default([]),
  sandbox: z
    .object({
      kind: z.enum(SANDBOX_KINDS),
      defaultProfile: z.string(),
      profiles: z.array(
        z.object({
          name: z.string(),
          settingsFile: z.string(),
          allowedHosts: z.array(z.string()),
          credentials: z.array(z.string()),
          credentialFiles: z.array(z.string()),
        }),
      ),
      agentWrapper: z.array(z.string()),
      gateWrapper: z.array(z.string()),
      container: z.object({
        runtime: z.enum(CONTAINER_RUNTIMES),
        image: z.string(),
        proxyImage: z.string(),
        network: z.enum(CONTAINER_NETWORKS),
        cpus: z.number().nullable(),
        memory: z.string(),
        pids: z.number().nullable(),
        cacheVolume: z.string(),
      }),
    })
    .default(HOST_SANDBOX),
  environment: z.object({ up: z.array(z.string()), down: z.array(z.string()) }).default(NO_ENVIRONMENT),
  scoring: storedScoringSettings,
  promptTuning: storedPromptTuningSettings,
  reviewGuide: storedReviewGuideSettings,
});

const strings: z.ZodType<string[]> = z.array(z.string());

const counters: z.ZodType<Record<string, number>> = z.record(z.string(), z.number());

const properties: z.ZodType<Record<string, unknown>> = z.record(z.string(), z.unknown());

const decisionCounts: z.ZodType<DecisionCounts> = z.object({ open: z.number(), answered: z.number(), assumed: z.number() });

const archived: z.ZodType<Archived> = z.object({ kind: z.enum(ARCHIVE_KINDS), at: z.string(), note: z.string(), phase: z.string() });

const issueGroup: z.ZodType<IssueGroup> = z.object({
  key: z.string(),
  title: z.string(),
  url: z.string(),
  open: z.boolean(),
  rank: z.number(),
  owner: z.enum(ISSUE_OWNERS).optional(),
});

const sourceUpdates: z.ZodType<SourceUpdates> = z.record(z.string(), z.object({ status: z.string(), assignee: z.string(), ask: z.boolean() }));

const sourceComments: z.ZodType<SourceComment[]> = z.array(
  z.object({ author: z.string(), createdAt: z.string(), body: z.string(), url: z.string() }),
);

const sourceWriteBack: z.ZodType<SourceWriteBack> = z
  .object({ title: z.boolean(), description: z.boolean() })
  .partial()
  .transform((value) => ({ ...DEFAULT_WRITE_BACK, ...value }));

const splitChild = z.object({ title: z.string(), description: z.string(), repositories: z.array(z.string()) });

const proposedSplit: z.ZodType<ProposedSplit> = z.object({ children: z.array(splitChild), proposedAt: z.string() });

const itemSplit: z.ZodType<ItemSplit> = z.object({ children: z.array(z.string()), at: z.string() });

const pendingSourceUpdate: z.ZodType<PendingSourceUpdate> = z.object({
  moment: z.string(),
  sourceName: z.string(),
  status: z.string(),
  assignee: z.string(),
  proposedAt: z.string(),
});

const coveredIssues: z.ZodType<CoveredIssue[]> = z.array(z.object({ externalId: z.string(), url: z.string(), title: z.string() }));
const sourceReports: z.ZodType<SourceReports> = z.object({ estimateHours: z.number().nullable(), pullRequestUrls: z.array(z.string()) });

const takeOver: z.ZodType<TakeOver> = z.object({
  checked: z.boolean(),
  checkedAt: z.string().default(''),
  rootRepository: z.string(),
  pullRequests: z.array(
    z.object({
      repository: z.string(),
      number: z.number(),
      url: z.string(),
      title: z.string(),
      branch: z.string(),
      baseBranch: z.string(),
      updatedAt: z.string(),
      linkedIssue: z.string(),
    }),
  ),
  sharesSourceOf: z.string().nullable(),
});

const pullRequestCursor = z.object({
  notesUpTo: z.string(),
  notesAtNewest: z.array(z.string()),
  reportedFailedChecksOf: z.string(),
  reportedState: z.enum(PULL_REQUEST_STATES),
  updatedAt: z.string().default(''),
});

const triggerState: z.ZodType<TriggerState> = z.preprocess(
  withWatchedItems,
  z.object({
    lastFiredAt: z.string().nullable(),
    lastPolledAt: z.string().nullable(),
    lastEventAt: z.string().nullable(),
    problem: z.string(),
    failedPolls: z.number().default(0),
    nextPollAt: z.string().nullable().default(null),
    dedupe: z.record(z.string(), z.string()),
    watched: z.record(z.string(), z.object({ handledBefore: z.string(), pullRequests: z.record(z.string(), pullRequestCursor) })),
  }),
);

const pullRequestFactsColumn: z.ZodType<PullRequestFacts[]> = z.array(
  z.object({
    url: z.string(),
    title: z.string().default(''),
    draft: z.boolean().default(false),
    state: z.enum(PULL_REQUEST_STATES),
    headSha: z.string(),
    failedChecks: z.array(z.string()),
    reviewDecision: z.enum(REVIEW_DECISIONS),
    mergeable: z.enum(MERGEABLE_STATES),
    updatedAt: z.string(),
    observedAt: z.string(),
  }),
);

const steer: z.ZodType<Steer> = z.object({ mode: z.enum(STEER_MODES), state: z.enum(STEER_STATES) });

const agentProcess: z.ZodType<AgentProcess> = z.object({ group: z.number().int(), host: z.string(), leaderStart: z.string() });

const gateResults: z.ZodType<GateResult[]> = z.array(z.object({ name: z.string(), passed: z.boolean(), log: z.string() }));

const questions: z.ZodType<Question[]> = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    question: z.string(),
    options: z.array(z.object({ key: z.string(), text: z.string() })),
    recommended: z.string(),
    confidence: z.number(),
    why: z.string(),
  }),
);

const factoryEvent: z.ZodType<FactoryEvent> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('item.created'), itemId: z.string() }),
  z.object({ type: z.literal('item.changed'), itemId: z.string(), fields: z.array(z.enum(ITEM_FIELDS)).optional() }),
  z.object({ type: z.literal('item.archived'), itemId: z.string(), sourceUpdate: z.enum(SOURCE_UPDATE_ANSWERS).optional() }),
  z.object({
    type: z.literal('item.reported'),
    itemId: z.string(),
    estimateHours: z.number().nullable(),
    pullRequests: z.array(z.object({ url: z.string(), title: z.string(), comment: z.string().default('') })),
  }),
  z.object({ type: z.literal('item.sourceStatusPicked'), itemId: z.string(), status: z.string() }),
  z.object({ type: z.literal('item.sourceUpdateApproved'), itemId: z.string(), status: z.string(), assignee: z.string() }),
  z.object({
    type: z.literal('item.moved'),
    itemId: z.string(),
    from: z.string(),
    to: z.string(),
    note: z.string(),
    sourceUpdate: z.enum(SOURCE_UPDATE_ANSWERS).optional(),
  }),
  z.object({ type: z.literal('message.posted'), itemId: z.string(), messageId: z.string() }),
  z.object({ type: z.literal('step.started'), itemId: z.string(), stepId: z.string() }),
  z.object({ type: z.literal('step.output'), itemId: z.string(), stepId: z.string() }),
  z.object({ type: z.literal('step.finished'), itemId: z.string(), stepId: z.string() }),
  z.object({ type: z.literal('step.stalled'), itemId: z.string(), stepId: z.string(), quietMinutes: z.number() }),
  z.object({ type: z.literal('score.changed'), itemId: z.string(), stepId: z.string() }),
  z.object({ type: z.literal('guide.changed'), itemId: z.string() }),
  z.object({ type: z.literal('prompts.changed') }),
  z.object({ type: z.literal('inbox.changed'), entryId: z.string() }),
  z.object({ type: z.literal('settings.changed') }),
  z.object({ type: z.literal('chat.changed'), scope: z.string() }),
]);

function parseColumn<T>(schema: z.ZodType<T>, text: string, column: string): T {
  const parsed = schema.safeParse(JSON.parse(text));
  if (!parsed.success) {
    throw new Error(`the store column ${column} holds invalid JSON: ${parsed.error.message}`);
  }
  return parsed.data;
}

export const parseJson = {
  triggerState: (text: string) => parseColumn(triggerState, text, 'triggers.state'),
  teamSettings: (text: string) => parseColumn(teamSettings, text, 'teams.settings'),
  strings: (text: string, column: string) => parseColumn(strings, text, column),
  counters: (text: string) => parseColumn(counters, text, 'items.counters'),
  properties: (text: string, column: string) => parseColumn(properties, text, column),
  decisionCounts: (text: string) => parseColumn(decisionCounts, text, 'items.decisions'),
  archived: (text: string | null) => (text === null ? null : parseColumn(archived, text, 'items.archived')),
  sourceReports: (text: string | null) => (text === null ? null : parseColumn(sourceReports, text, 'items.source_reports')),
  issueGroup: (text: string | null) => (text === null ? null : parseColumn(issueGroup, text, 'inbox_entries.issue_group')),
  coveredIssues: (text: string) => parseColumn(coveredIssues, text, 'items.covered_issues'),
  sourceUpdates: (text: string) => parseColumn(sourceUpdates, text, 'sources.updates'),
  sourceWriteBack: (text: string) => parseColumn(sourceWriteBack, text, 'sources.write_back'),
  sourceComments: (text: string) => parseColumn(sourceComments, text, 'inbox_entries.comments'),
  proposedSplit: (text: string | null) => (text === null ? null : parseColumn(proposedSplit, text, 'items.proposed_split')),
  itemSplit: (text: string | null) => (text === null ? null : parseColumn(itemSplit, text, 'items.split_into')),
  pendingSourceUpdate: (text: string | null) => (text === null ? null : parseColumn(pendingSourceUpdate, text, 'items.pending_source_update')),
  takeOver: (text: string) => parseColumn(takeOver, text, 'items.take_over'),
  gateResults: (text: string) => parseColumn(gateResults, text, 'steps.gate'),
  agentProcess: (text: string) => parseColumn(agentProcess, text, 'steps.process'),
  steer: (text: string) => parseColumn(steer, text, 'messages.steer'),
  pullRequestFacts: (text: string) => parseColumn(pullRequestFactsColumn, text, 'items.pull_request_facts'),
  questions: (text: string) => parseColumn(questions, text, 'steps.questions'),
  event: (text: string) => parseColumn(factoryEvent, text, 'events.payload'),
  scoreCriteria: (text: string) => parseColumn(scoreCriteriaSchema, text, 'scores.criteria'),
  promptIssues: (text: string) => parseColumn(promptIssuesSchema, text, 'scores.prompt_issues'),
};

function enumParser<T extends string>(values: readonly T[], column: string): (value: string) => T {
  return (value) => {
    const known = values.find((candidate) => candidate === value);
    if (known === undefined) {
      throw new Error(`the store column ${column} holds the unknown value '${value}'`);
    }
    return known;
  };
}

export const parseEnum = {
  triggerKind: enumParser<TriggerKind>(TRIGGER_KINDS, 'triggers.kind'),
  role: enumParser<Role>(ROLES, 'memberships.role'),
  author: enumParser<Author>(AUTHORS, 'messages.author'),
  inboxState: enumParser<InboxState>(INBOX_STATES, 'inbox_entries.state'),
  owner: enumParser<IssueOwner>(ISSUE_OWNERS, 'inbox_entries.owner'),
  stepState: enumParser<StepState>(STEP_STATES, 'steps.state'),
  failure: enumParser<FailureClass>(FAILURE_CLASSES, 'steps.failure'),
  stepKind: enumParser<'agent' | 'command'>(['agent', 'command'], 'steps.kind'),
  scoreState: enumParser<ScoreState>(SCORE_STATES, 'scores.state'),
  proposalState: enumParser<ProposalState>(PROPOSAL_STATES, 'prompt_proposals.state'),
  notificationKind: enumParser<NotificationKind>(NOTIFICATION_KINDS, 'notifications.kind'),
  costSource: enumParser<'reported' | 'estimated' | 'unknown'>(['reported', 'estimated', 'unknown'], 'usage.cost_source'),
};

export function toJson(value: unknown): string {
  return JSON.stringify(value);
}
