import { itemPullRequestStatus, pullRequestStatusOf } from '../domain/pull-requests.ts';
import type { PullRequestFacts } from '../domain/pull-requests.ts';
import type { Score, ScorerSettings } from '../domain/scores.ts';
import { scorersOf } from '../scoring/index.ts';
import { scoreView } from './score-views.ts';
import type { Step, Usage } from '../domain/steps.ts';
import { triggerIdOfCreator } from '../domain/triggers.ts';
import { ASSIGN_TO_ME } from '../domain/work.ts';
import type { Item, Source } from '../domain/work.ts';
import { MERGE_SIDE_STEP, SPLIT_SIDE_STEP } from '../domain/workflow.ts';
import type { Lane, PersonAction, Phase, PersonPhase, Workflow } from '../domain/workflow.ts';
import type {
  ItemCard,
  PhaseSummary,
  SourceUpdatePreview,
  SourceUpdatePreviews,
  SourceUpdateView,
  SplitChildView,
  PullRequestStatusView,
  StepView,
  UsageTotals,
  WorkflowSummary,
} from './contract.ts';
import { archiveUpdateOf, moveUpdateOf } from '../sources/index.ts';
import type { MomentUpdate } from '../sources/index.ts';

export const NO_USAGE: UsageTotals = {
  costUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  durationMs: 0,
  steps: 0,
  failedSteps: 0,
  unreportedSteps: 0,
};

export function addTotals(left: UsageTotals, right: UsageTotals): UsageTotals {
  return {
    costUsd: left.costUsd + right.costUsd,
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    cacheReadTokens: left.cacheReadTokens + right.cacheReadTokens,
    cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
    durationMs: left.durationMs + right.durationMs,
    steps: left.steps + right.steps,
    failedSteps: left.failedSteps + right.failedSteps,
    unreportedSteps: left.unreportedSteps + right.unreportedSteps,
  };
}

export function usageTotals(usages: Usage[], steps: Step[]): UsageTotals {
  const reportedSteps = new Set(usages.filter((usage) => usage.inputTokens !== null || usage.outputTokens !== null).map((usage) => usage.stepId));
  return {
    costUsd: sum(usages, (usage) => usage.costUsd),
    inputTokens: sum(usages, (usage) => usage.inputTokens),
    outputTokens: sum(usages, (usage) => usage.outputTokens),
    cacheReadTokens: sum(usages, (usage) => usage.cacheReadTokens),
    cacheWriteTokens: sum(usages, (usage) => usage.cacheWriteTokens),
    durationMs: sum(usages, (usage) => usage.durationMs),
    steps: steps.length,
    failedSteps: steps.filter((step) => step.state === 'failed').length,
    unreportedSteps: steps.filter((step) => step.kind === 'agent' && step.state !== 'running' && !reportedSteps.has(step.id)).length,
  };
}

function sum<T>(rows: T[], valueOf: (row: T) => number | null): number {
  return rows.reduce((total, row) => total + (valueOf(row) ?? 0), 0);
}

export function phaseSummary(phase: Phase): PhaseSummary {
  return { id: phase.id, title: phase.title, kind: phase.kind, lane: phase.lane };
}

export function workflowSummary(workflow: Workflow): WorkflowSummary {
  return {
    name: workflow.name,
    title: workflow.title,
    description: workflow.description,
    phases: workflow.phases.map(phaseSummary),
    splits: workflow.sideSteps.some((step) => step.id === SPLIT_SIDE_STEP),
    merges: workflow.sideSteps.some((step) => step.id === MERGE_SIDE_STEP),
  };
}

export function workflowForDisplay(workflows: Workflow[], name: string): Workflow {
  return (
    workflows.find((workflow) => workflow.name === name) ?? {
      name,
      title: name,
      description: '',
      start: '',
      takeOver: null,
      phases: [],
      sideSteps: [],
    }
  );
}

export function phaseForDisplay(workflow: Workflow, id: string): Phase {
  return workflow.phases.find((phase) => phase.id === id) ?? { kind: 'done', id, title: id, lane: 'waiting', sourceStatus: null };
}

export function personPhase(phase: Phase): PersonPhase | undefined {
  return phase.kind === 'person' ? phase : undefined;
}

export function actionsOf(phase: Phase): PersonAction[] {
  return phase.kind === 'person' || phase.kind === 'interactive' ? phase.actions : [];
}

export function laneOf(phase: Phase, steps: Step[]): Lane {
  const turnRuns = phase.kind === 'interactive' && steps.some((step) => step.state === 'running' && step.phase === phase.id);
  return turnRuns ? 'working' : phase.lane;
}

interface ReviewPoint {
  step: string;
  text: string;
  fromReviewer: boolean;
}

export function reviewPointsOf(workflow: Workflow, phase: Phase, steps: Step[]): ReviewPoint[] {
  if (phase.kind !== 'person') {
    return [];
  }
  const isSideStep = (step: Step) => workflow.sideSteps.some((side) => side.id === step.phase);
  const lastWorkIndex = steps.findLastIndex((step) => step.kind === 'agent' && !isSideStep(step));
  if (lastWorkIndex < 0) {
    return [];
  }
  return steps.slice(lastWorkIndex).flatMap((step, index) => {
    const fromReviewer = index > 0;
    if (fromReviewer && !isSideStep(step)) {
      return [];
    }
    return step.reviewPoints.map((text) => ({ step: step.name, text, fromReviewer }));
  });
}

function gateOf(steps: Step[]): ItemCard['gate'] {
  const lastGate = steps.findLast((step) => step.gate.length > 0)?.gate ?? [];
  if (lastGate.length === 0) {
    return 'none';
  }
  return lastGate.every((check) => check.passed) ? 'passed' : 'failed';
}

export function sourceUpdatePreview(source: Source, momentUpdate: MomentUpdate | undefined): SourceUpdatePreview | null {
  if (momentUpdate === undefined || !momentUpdate.update.ask) {
    return null;
  }
  const { moment, update } = momentUpdate;
  return { moment, sourceName: source.name, status: update.status, assignee: update.assignee, assignsToMe: update.assignee === ASSIGN_TO_ME };
}

export function sourceUpdatePreviewsOf(source: Source | undefined, workflow: Workflow, actions: PersonAction[]): SourceUpdatePreviews {
  if (source === undefined) {
    return { actions: {}, settled: null, dropped: null };
  }
  const previews = actions.flatMap((action) => {
    const to = action.to;
    const preview =
      to === null
        ? null
        : sourceUpdatePreview(
            source,
            moveUpdateOf(
              source,
              to,
              workflow.phases.find((phase) => phase.id === to),
            ),
          );
    return preview === null ? [] : [[action.id, preview] as const];
  });
  return {
    actions: Object.fromEntries(previews),
    settled: sourceUpdatePreview(source, archiveUpdateOf(source, 'settled')),
    dropped: sourceUpdatePreview(source, archiveUpdateOf(source, 'dropped')),
  };
}

export function sourceUpdateView({ pendingSourceUpdate, archived }: Item): SourceUpdateView | null {
  if (pendingSourceUpdate === null || archived !== null) {
    return null;
  }
  return { ...pendingSourceUpdate, assignsToMe: pendingSourceUpdate.assignee === ASSIGN_TO_ME };
}

export function pullRequestViews(facts: PullRequestFacts[]): PullRequestStatusView[] {
  return facts
    .map((pullRequest): PullRequestStatusView => {
      const [, repository = '', number = '0'] = /github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)/.exec(pullRequest.url) ?? [];
      return {
        url: pullRequest.url,
        repository,
        number: Number(number),
        title: pullRequest.title,
        state: pullRequest.state === 'open' && pullRequest.draft ? 'draft' : pullRequest.state,
        status: pullRequestStatusOf(pullRequest),
        failedChecks: pullRequest.failedChecks,
        reviewDecision: pullRequest.reviewDecision,
        observedAt: pullRequest.observedAt,
      };
    })
    .toSorted((first, second) => STATE_ORDER.indexOf(first.state) - STATE_ORDER.indexOf(second.state) || first.url.localeCompare(second.url));
}

const STATE_ORDER: PullRequestStatusView['state'][] = ['open', 'draft', 'merged', 'closed'];

export function itemCard(
  item: Item,
  workflow: Workflow,
  steps: Step[],
  usages: Usage[],
  working: boolean,
  splitChildren: SplitChildView[],
): ItemCard {
  const phase = phaseForDisplay(workflow, item.phase);
  const running = working ? steps.findLast((step) => step.state === 'running') : undefined;
  return {
    key: item.key,
    title: item.title,
    workflow: item.workflow,
    phase: item.phase,
    phaseTitle: phase.title,
    lane: laneOf(phase, steps),
    repositories: item.repositories,
    sourceUrl: item.source?.url ?? '',
    trigger: triggerOfItem(item),
    activeStep: running ? { name: running.name, startedAt: running.startedAt, agent: running.agent } : null,
    reviewPoints: reviewPointsOf(workflow, phase, steps).length,
    decisions: item.decisions,
    gate: gateOf(steps),
    pullRequestStatus: itemPullRequestStatus(item.pullRequestFacts),
    pullRequests: pullRequestViews(item.pullRequestFacts),
    sourceUpdate: sourceUpdateView(item),
    splitInto:
      item.splitInto === null ? null : { total: item.splitInto.children.length, finished: splitChildren.filter((child) => child.finished).length },
    splitFrom: item.splitFrom,
    costUsd: usageTotals(usages, steps).costUsd,
    archived: item.archived,
    updatedAt: item.updatedAt,
  };
}

export function stepView(step: Step, usages: Usage[], files: string[], scores: Score[] = [], scorers: ScorerSettings[] = []): StepView {
  const own = usages.filter((usage) => usage.stepId === step.id);
  return {
    id: step.id,
    name: step.name,
    phase: step.phase,
    kind: step.kind,
    round: step.round,
    agent: step.agent,
    model: step.model,
    effort: step.effort,
    state: step.state,
    outcome: step.outcome,
    failure: step.failure,
    summary: step.summary,
    reviewPoints: step.reviewPoints,
    gate: step.gate,
    startedAt: step.startedAt,
    endedAt: step.endedAt,
    files,
    promptFile: step.promptFile,
    scorable: scorersOf(step, scorers).length > 0,
    scores: scores.filter((score) => score.stepId === step.id).map(scoreView),
    usage: {
      ...usageTotals(own, [step]),
      models: own.map((usage) => ({
        model: usage.model,
        costUsd: usage.costUsd ?? 0,
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
      })),
    },
  };
}

export function triggerOfItem(item: Item): string | null {
  const triggerId = triggerIdOfCreator(item.createdBy);
  return triggerId === undefined ? null : triggerId.slice(item.teamId.length + 1) || triggerId;
}
