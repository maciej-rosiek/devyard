import { PULL_REQUEST_STATUSES, type PullRequestStatus } from '../../../../src/domain/pull-requests.ts';
import type { ItemCard, ItemDetail, PullRequestStatusView, StepView, UsageTotals } from '../../../../src/api/contract.ts';
import type { ScoreView } from '../../../../src/api/score-contract.ts';
import type { SourceComment } from '../../../../src/domain/work.ts';
import { NO_PREVIEWS } from './source-updates.ts';
import { ACTIONS_OF_FORM, hoursAgo, phaseOf, workflowNamed } from './workflows.ts';

const MINUTE = 60_000;

export interface StepUsage {
  model: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface StepDraft {
  name: string;
  phase: string;
  kind?: StepView['kind'];
  round?: number;
  agent?: string;
  model?: string;
  effort?: string;
  state?: StepView['state'];
  outcome: string;
  failure?: StepView['failure'];
  summary?: string[];
  reviewPoints?: string[];
  gate?: StepView['gate'];
  startedAt: string;
  minutes: number | null;
  files?: string[];
  usage?: StepUsage[];
  scores?: ScoreView[];
}

const AGENT_FILES = ['prompt.md', 'message.md', 'result.json', 'agent.log'];

const PROMPT_OF_PHASE: Record<string, string> = { specifying: 'specify.md', building: 'build.md', reviewing: 'review.md', publish: 'publish.md' };

export function score(id: string, value: number, startedAt: string, details: Partial<ScoreView> = {}): ScoreView {
  return {
    id,
    scorerId: 'quality',
    promptHash: '3f2a91c0',
    requestedBy: null,
    state: 'finished',
    score: value,
    criteria: [],
    summary: '',
    promptIssues: [],
    error: '',
    costUsd: 0.04,
    startedAt,
    endedAt: startedAt,
    ...details,
  };
}

export function step(draft: StepDraft): StepView {
  const kind = draft.kind ?? 'agent';
  const usage = draft.usage ?? [];
  const durationMs = draft.minutes === null ? Date.now() - Date.parse(draft.startedAt) : draft.minutes * MINUTE;
  const state = draft.state ?? (draft.minutes === null ? 'running' : 'finished');
  const sum = (pick: (entry: StepUsage) => number) => usage.reduce((total, entry) => total + pick(entry), 0);
  return {
    id: `step-${draft.name}`,
    name: draft.name,
    phase: draft.phase,
    kind,
    round: draft.round ?? 1,
    agent: kind === 'agent' ? (draft.agent ?? 'claude') : '',
    model: kind === 'agent' ? (draft.model ?? 'opus') : '',
    effort: kind === 'agent' ? (draft.effort ?? 'medium') : '',
    state,
    outcome: draft.outcome,
    failure: draft.failure ?? null,
    summary: draft.summary ?? [],
    reviewPoints: draft.reviewPoints ?? [],
    gate: draft.gate ?? [],
    startedAt: draft.startedAt,
    endedAt: draft.minutes === null ? null : new Date(Date.parse(draft.startedAt) + draft.minutes * MINUTE).toISOString(),
    files: draft.files ?? (kind === 'agent' ? AGENT_FILES : (draft.gate?.map((check) => check.log) ?? [])),
    promptFile: kind === 'agent' ? (PROMPT_OF_PHASE[draft.phase] ?? `${draft.phase}.md`) : '',
    scorable: kind === 'agent' && state === 'finished',
    scores: draft.scores ?? [],
    usage: {
      costUsd: sum((entry) => entry.costUsd),
      inputTokens: sum((entry) => entry.inputTokens),
      outputTokens: sum((entry) => entry.outputTokens),
      cacheReadTokens: sum((entry) => entry.cacheReadTokens),
      cacheWriteTokens: sum((entry) => entry.cacheWriteTokens),
      durationMs,
      steps: 1,
      failedSteps: state === 'failed' ? 1 : 0,
      unreportedSteps: kind === 'agent' && usage.length === 0 ? 1 : 0,
      models: usage.map((entry) => ({
        model: entry.model,
        costUsd: entry.costUsd,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
      })),
    },
  };
}

export function opus(costUsd: number, inputTokens: number, outputTokens: number, cacheReadTokens: number): StepUsage[] {
  return [
    { model: 'claude-opus-4-7', costUsd, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens: Math.round(cacheReadTokens * 0.08) },
    { model: 'claude-haiku-4-5', costUsd: 0.02, inputTokens: 9_400, outputTokens: 1_100, cacheReadTokens: 0, cacheWriteTokens: 0 },
  ];
}

export function gateChecks(...names: string[]): StepView['gate'] {
  return names.map((name) => ({ name, passed: true, log: `gate-${name}.log` }));
}

function totalsOf(steps: StepView[]): UsageTotals {
  return steps.reduce<UsageTotals>(
    (total, current) => ({
      costUsd: total.costUsd + current.usage.costUsd,
      inputTokens: total.inputTokens + current.usage.inputTokens,
      outputTokens: total.outputTokens + current.usage.outputTokens,
      cacheReadTokens: total.cacheReadTokens + current.usage.cacheReadTokens,
      cacheWriteTokens: total.cacheWriteTokens + current.usage.cacheWriteTokens,
      durationMs: total.durationMs + current.usage.durationMs,
      steps: total.steps + 1,
      failedSteps: total.failedSteps + current.usage.failedSteps,
      unreportedSteps: total.unreportedSteps + current.usage.unreportedSteps,
    }),
    {
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      durationMs: 0,
      steps: 0,
      failedSteps: 0,
      unreportedSteps: 0,
    },
  );
}

export interface ItemDraft {
  key: string;
  title: string;
  description: string;
  workflow: string;
  phase: string;
  form?: ItemDetail['phase']['form'];
  repositories: string[];
  branch?: string;
  sourceStatus?: string;
  sourceComments?: SourceComment[];
  sourceUpdate?: ItemDetail['sourceUpdate'];
  sourceUpdatePreviews?: ItemDetail['sourceUpdatePreviews'];
  proposedSplit?: ItemDetail['proposedSplit'];
  splitInto?: ItemDetail['splitInto'];
  splitFrom?: ItemDetail['splitFrom'];
  note?: string;
  decisions?: ItemDetail['decisions'];
  archived?: ItemDetail['archived'];
  questions?: ItemDetail['questions'];
  reviewPoints?: ItemDetail['reviewPoints'];
  evidence?: ItemDetail['evidence'];
  steps?: StepView[];
  messages?: ItemDetail['messages'];
  links?: ItemDetail['links'];
  itemDocFiles?: string[];
  coveredIssues?: ItemDetail['coveredIssues'];
  takenOver?: ItemDetail['takenOver'];
  pullRequests?: ItemDetail['pullRequests'];
  trigger?: string;
  createdAt: string;
  updatedAt: string;
}

const STATE_OF_STATUS: Partial<Record<PullRequestStatus, PullRequestStatusView['state']>> = { draft: 'draft', merged: 'merged', closed: 'closed' };

const REVIEW_OF_STATUS: Partial<Record<PullRequestStatus, PullRequestStatusView['reviewDecision']>> = {
  approved: 'approved',
  merged: 'approved',
  'changes-requested': 'changes-requested',
};

export function pullRequest(
  repository: string,
  number: number,
  title: string,
  status: PullRequestStatus,
  details: Partial<PullRequestStatusView> = {},
): PullRequestStatusView {
  return {
    url: `https://github.com/acme/${repository}/pull/${number}`,
    repository,
    number,
    title,
    state: STATE_OF_STATUS[status] ?? 'open',
    status,
    failedChecks: [],
    reviewDecision: REVIEW_OF_STATUS[status] ?? 'review-required',
    observedAt: hoursAgo(0.2),
    ...details,
  };
}

const STATE_ORDER: PullRequestStatusView['state'][] = ['open', 'draft', 'merged', 'closed'];

function sortedPullRequests(pullRequests: PullRequestStatusView[]): PullRequestStatusView[] {
  return pullRequests.toSorted((first, second) => STATE_ORDER.indexOf(first.state) - STATE_ORDER.indexOf(second.state));
}

function mostUrgentStatus(pullRequests: ItemDetail['pullRequests']): ItemDetail['pullRequestStatus'] {
  const ranks = pullRequests.map((pullRequest) => PULL_REQUEST_STATUSES.indexOf(pullRequest.status));
  return PULL_REQUEST_STATUSES[Math.min(...ranks)] ?? null;
}

function slugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 44);
}

export function itemDetail(draft: ItemDraft): ItemDetail {
  const workflow = workflowNamed(draft.workflow);
  const form = draft.form ?? 'none';
  const branch = draft.branch ?? `feat/${slugOf(draft.title)}`;
  const steps = draft.steps ?? [];
  return {
    key: draft.key,
    title: draft.title,
    description: draft.description,
    workflow,
    phase: { ...phaseOf(workflow, draft.phase), form, actions: ACTIONS_OF_FORM[form] },
    failedPhase: null,
    repositories: draft.repositories,
    branch,
    worktreeDir: `/srv/devyard/worktrees/${branch.replace('/', '-')}`,
    worktreeKeptBecause: '',
    trigger: draft.trigger ?? null,
    source: draft.trigger
      ? null
      : {
          kind: 'linear',
          name: 'Linear',
          externalId: draft.key,
          url: `https://linear.app/acme/issue/${draft.key}/${slugOf(draft.title)}`,
          status: draft.sourceStatus ?? 'In Progress',
          comments: draft.sourceComments ?? [],
        },
    sourceUpdate: draft.sourceUpdate ?? null,
    sourceUpdatePreviews: draft.sourceUpdatePreviews ?? NO_PREVIEWS,
    proposedSplit: draft.proposedSplit ?? null,
    splitInto: draft.splitInto ?? [],
    splitFrom: draft.splitFrom ?? null,
    coveredIssues: draft.coveredIssues ?? [],
    takenOver: draft.takenOver ?? [],
    agentRunning: steps.some((step) => step.state === 'running' && step.kind === 'agent'),
    pullRequestStatus: mostUrgentStatus(draft.pullRequests ?? []),
    pullRequests: sortedPullRequests(draft.pullRequests ?? []),
    note: draft.note ?? '',
    decisions: draft.decisions ?? { open: 0, answered: 0, assumed: 0 },
    archived: draft.archived ?? null,
    questions: draft.questions ?? [],
    reviewPoints: draft.reviewPoints ?? [],
    evidence: draft.evidence ?? [],
    mockBoards: [],
    steps,
    messages: draft.messages ?? [],
    attachments: [],
    links: draft.links ?? [],
    usage: totalsOf(steps),
    itemDocFiles: draft.itemDocFiles ?? [],
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

export function cardOf(detail: ItemDetail): ItemCard {
  const active = detail.steps.find((candidate) => candidate.state === 'running');
  const lastGate = detail.steps.findLast((candidate) => candidate.gate.length > 0);
  return {
    key: detail.key,
    title: detail.title,
    workflow: detail.workflow.name,
    phase: detail.phase.id,
    phaseTitle: detail.phase.title,
    lane: detail.archived ? 'done' : detail.phase.lane,
    repositories: detail.repositories,
    sourceUrl: detail.source?.url ?? '',
    trigger: detail.trigger,
    activeStep: active ? { name: active.name, startedAt: active.startedAt, agent: `${active.agent} ${active.model}` } : null,
    reviewPoints: detail.reviewPoints.length,
    decisions: detail.decisions,
    gate: lastGate ? (lastGate.gate.every((check) => check.passed) ? 'passed' : 'failed') : 'none',
    pullRequestStatus: detail.pullRequestStatus,
    pullRequests: detail.pullRequests,
    sourceUpdate: detail.sourceUpdate,
    splitInto:
      detail.splitInto.length > 0 ? { total: detail.splitInto.length, finished: detail.splitInto.filter((child) => child.finished).length } : null,
    splitFrom: detail.splitFrom?.key ?? null,
    costUsd: detail.usage.costUsd,
    archived: detail.archived,
    updatedAt: detail.updatedAt,
  };
}
