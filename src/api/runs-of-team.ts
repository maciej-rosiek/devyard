import type { Score } from '../domain/scores.ts';
import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import type { Step, Usage } from '../domain/steps.ts';
import type { Team, User } from '../domain/tenancy.ts';
import type { Item, Message } from '../domain/work.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { RunKind, RunOrigin, RunState, RunView, RunsQuery, RunsResponse } from './contract.ts';
import type { ApiDeps } from './deps.ts';
import { scorersOf } from '../scoring/index.ts';
import { runArtifacts } from './run-artifacts.ts';
import { batchRuns } from './batch-runs.ts';
import { averageScore } from './score-views.ts';
import { selectRuns } from './runs.ts';
import { phaseForDisplay, triggerOfItem, workflowForDisplay } from './summaries.ts';

const DEVYARD = 'Devyard';

interface RunContext {
  item: Item;
  workflow: Workflow;
  itemSteps: Step[];
  usages: Usage[];
  scores: Score[];
  scorable: boolean;
  now: number;
}

function groupBy<T>(values: T[], keyOf: (value: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const value of values) {
    groups.set(keyOf(value), [...(groups.get(keyOf(value)) ?? []), value]);
  }
  return groups;
}

function kindOf(step: Step, workflow: Workflow): RunKind {
  if (step.kind === 'command') {
    return 'gate';
  }
  return workflow.sideSteps.some((side) => side.id === step.phase) ? 'side' : 'agent';
}

function stateOf(step: Step, { item, workflow, itemSteps }: RunContext): RunState {
  if (step.state === 'failed' && step.summary.includes(STOPPED_STEP_SUMMARY)) {
    return 'cancelled';
  }
  if (step.state !== 'finished') {
    return step.state;
  }
  const isLatest = itemSteps.at(-1)?.id === step.id;
  return isLatest && item.archived === null && phaseForDisplay(workflow, item.phase).kind === 'person' ? 'blocked' : 'finished';
}

function reportedSum(usages: Usage[], valueOf: (usage: Usage) => number | null): number | null {
  const values = usages.map(valueOf).filter((value) => value !== null);
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0);
}

function durationOf(step: Step, usages: Usage[], now: number): number {
  const reported = reportedSum(usages, (usage) => usage.durationMs);
  if (reported !== null) {
    return reported;
  }
  const end = step.endedAt === null ? now : Date.parse(step.endedAt);
  return Math.max(0, end - Date.parse(step.startedAt));
}

function baseRun(step: Step, context: RunContext): RunView {
  const { item, workflow, usages } = context;
  const kind = kindOf(step, workflow);
  const tokens = reportedSum(usages, (usage) =>
    usage.inputTokens === null && usage.outputTokens === null ? null : (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
  );
  return {
    id: step.id,
    stepId: step.id,
    kind,
    title: item.title,
    itemKey: item.key,
    stepName: step.name,
    phase: step.phase,
    phaseTitle: kind === 'side' ? step.phase : phaseForDisplay(workflow, step.phase).title,
    workflow: item.workflow,
    state: stateOf(step, context),
    outcome: step.outcome,
    failure: step.failure,
    origin: 'engine',
    startedBy: DEVYARD,
    steer: null,
    agent: step.agent,
    model: step.model,
    startedAt: step.startedAt,
    endedAt: step.endedAt,
    durationMs: durationOf(step, usages, context.now),
    tokens,
    costUsd: reportedSum(usages, (usage) => usage.costUsd),
    artifacts: { images: 0, videos: 0, pullRequests: [] },
    score: averageScore(context.scores),
    promptFile: step.promptFile,
    scorerId: '',
    scorable: context.scorable,
    scoring: context.scores.some((score) => score.state === 'queued' || score.state === 'running'),
    batchRuns: 0,
  };
}

function scoreRun(score: Score, step: Step, item: Item, workflow: Workflow, now: number, viewer: User): RunView {
  const end = score.endedAt === null ? now : Date.parse(score.endedAt);
  const tokens = score.inputTokens === null && score.outputTokens === null ? null : (score.inputTokens ?? 0) + (score.outputTokens ?? 0);
  return {
    id: score.id,
    stepId: step.id,
    kind: 'score',
    title: item.title,
    itemKey: item.key,
    stepName: `${step.name} / ${score.scorerId}`,
    phase: step.phase,
    phaseTitle: phaseForDisplay(workflow, step.phase).title,
    workflow: item.workflow,
    state: score.state === 'queued' ? 'running' : score.state,
    outcome: score.state === 'queued' ? 'queued' : score.score === null ? score.error : score.score.toFixed(2),
    failure: null,
    origin: score.requestedBy === null ? 'engine' : 'person',
    startedBy: score.requestedBy === null ? DEVYARD : nameOf(score.requestedBy, viewer),
    steer: null,
    agent: score.agent,
    model: score.scorerModel,
    startedAt: score.startedAt,
    endedAt: score.endedAt,
    durationMs: score.durationMs ?? Math.max(0, end - Date.parse(score.startedAt)),
    tokens,
    costUsd: score.costUsd,
    artifacts: { images: 0, videos: 0, pullRequests: [] },
    score: score.score,
    promptFile: score.promptFile,
    scorerId: score.scorerId,
    scorable: false,
    scoring: false,
    batchRuns: 0,
  };
}

function nameOf(userId: string, viewer: User): string {
  return userId === viewer.id ? viewer.name : userId;
}

function personMessageBefore(messages: Message[], after: string, before: string): Message | undefined {
  return messages.findLast((message) => message.author === 'person' && message.createdAt > after && message.createdAt <= before);
}

function originOf(
  run: RunView,
  context: RunContext,
  messages: Message[],
  manualSources: Set<string>,
  viewer: User,
): Pick<RunView, 'origin' | 'startedBy' | 'steer'> {
  const { item, itemSteps } = context;
  const index = itemSteps.findIndex((step) => step.id === run.id);
  const steers = messages.filter((message) => itemSteps[index]?.steeredBy.includes(message.id));
  const lastSteer = steers.at(-1);
  if (lastSteer?.steer) {
    const steer = { mode: lastSteer.steer.mode, text: steers.map((message) => message.body).join('\n\n') };
    return { origin: 'steer', startedBy: lastSteer.userId ? nameOf(lastSteer.userId, viewer) : 'a person', steer };
  }
  const previous = index > 0 ? itemSteps[index - 1] : undefined;
  const answer = personMessageBefore(messages, previous ? (previous.endedAt ?? previous.startedAt) : '', run.startedAt);
  if (previous === undefined) {
    const trigger = triggerOfItem(item);
    if (trigger !== null) {
      return { origin: 'trigger', startedBy: trigger, steer: null };
    }
    const origin: RunOrigin = item.source === null || manualSources.has(item.source.sourceId) ? 'manual' : 'inbox';
    return { origin, startedBy: nameOf(item.createdBy, viewer), steer: null };
  }
  if (run.kind === 'side' || answer !== undefined) {
    return { origin: 'person', startedBy: answer?.userId ? nameOf(answer.userId, viewer) : 'a person', steer: null };
  }
  return { origin: 'engine', startedBy: DEVYARD, steer: null };
}

export async function runsOf(deps: Pick<ApiDeps, 'store' | 'workflows'>, team: Team, viewer: User, query: RunsQuery): Promise<RunsResponse> {
  const { store } = deps;
  const [steps, usages, active, archived, workflows, sources, scores] = await Promise.all([
    store.steps.teamSteps(team.id),
    store.steps.usageOfTeam(team.id),
    store.work.items(team.id, { archived: false }),
    store.work.items(team.id, { archived: true }),
    deps.workflows.workflowsOf(team),
    store.intake.sources(team.id),
    store.scores.scoresOfTeam(team.id),
  ]);
  const scoresOfStep = groupBy(scores, (score) => score.stepId);
  const itemById = new Map([...active, ...archived].map((item) => [item.id, item]));
  const stepsOfItem = groupBy(
    steps.toSorted((first, second) => first.startedAt.localeCompare(second.startedAt)),
    (step) => step.itemId,
  );
  const usagesOfStep = groupBy(usages, (usage) => usage.stepId);
  const now = Date.now();
  const contexts = new Map<string, RunContext>();
  const runs = steps.flatMap((step) => {
    const item = itemById.get(step.itemId);
    if (item === undefined) {
      return [];
    }
    const context: RunContext = {
      item,
      workflow: workflowForDisplay(workflows, item.workflow),
      itemSteps: stepsOfItem.get(item.id) ?? [],
      usages: usagesOfStep.get(step.id) ?? [],
      scores: scoresOfStep.get(step.id) ?? [],
      scorable: scorersOf(step, team.settings.scoring.scorers).length > 0,
      now,
    };
    contexts.set(step.id, context);
    return [
      baseRun(step, context),
      ...context.scores.filter((score) => score.batchId === null).map((score) => scoreRun(score, step, item, context.workflow, now, viewer)),
    ];
  });
  runs.push(...batchRuns(scores, viewer, now));
  const selected = selectRuns(runs, query);
  const manualSources = new Set(sources.filter((source) => source.kind === 'manual').map((source) => source.id));
  const messagesOfItem = new Map<string, Promise<Message[]>>();
  const messagesOf = (itemId: string): Promise<Message[]> => {
    const known = messagesOfItem.get(itemId);
    if (known !== undefined) {
      return known;
    }
    const loading = store.work.messages(itemId);
    messagesOfItem.set(itemId, loading);
    return loading;
  };
  const stepDirs = new Map(steps.map((step) => [step.id, step.dir]));
  const enriched = await Promise.all(
    selected.runs.map(async (run) => {
      const context = run.kind === 'score' ? undefined : contexts.get(run.id);
      if (context === undefined) {
        return run;
      }
      const messages = await messagesOf(context.item.id);
      return { ...run, ...originOf(run, context, messages, manualSources, viewer), artifacts: runArtifacts(stepDirs.get(run.id) ?? '') };
    }),
  );
  return { ...selected, runs: enriched };
}
