import { RUN_KINDS, RUN_STATES } from '../../../../src/api/contract.ts';
import type { ItemDetail, RunKind, RunOrigin, RunState, RunView, RunsResponse, StepView } from '../../../../src/api/contract.ts';
import { selectRuns, RUNS_PAGE } from '../../../../src/api/runs.ts';
import { hasReportedUsage, stepDurationMs } from '../../lib/step-usage.ts';
import type { RouteCall } from '../client.ts';

const IMAGE_FILE = /evidence\/.*\.(png|jpe?g|gif|webp)$/i;
const VIDEO_FILE = /evidence\/.*\.(webm|mp4|mov)$/i;

function kindOf(item: ItemDetail, step: StepView): RunKind {
  if (step.kind === 'command') return 'gate';
  return item.workflow.phases.some((phase) => phase.id === step.phase) ? 'agent' : 'side';
}

function stateOf(item: ItemDetail, step: StepView, isLatest: boolean): RunState {
  if (step.state !== 'finished') return step.state;
  return isLatest && item.archived === null && item.phase.kind === 'person' ? 'blocked' : 'finished';
}

function originOf(item: ItemDetail, kind: RunKind, index: number): RunOrigin {
  if (index > 0) return kind === 'side' ? 'person' : 'engine';
  return item.source === null ? 'manual' : 'inbox';
}

function evidenceOf(item: ItemDetail, step: StepView, kind: 'image' | 'video', pattern: RegExp): number {
  const lastBuild = item.steps.findLast((candidate) => candidate.phase === 'building' && candidate.state === 'finished');
  const kept = lastBuild?.id === step.id ? item.evidence.filter((file) => file.kind === kind).length : 0;
  return kept + step.files.filter((file) => pattern.test(file)).length;
}

function averageOf(step: StepView): number | null {
  const values = step.scores.flatMap((score) => (score.score === null ? [] : [score.score]));
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;
}

function scoreRunsOf(item: ItemDetail, step: StepView): RunView[] {
  return step.scores.map((score) => ({
    id: `${item.key}/${score.id}`,
    stepId: step.id,
    kind: 'score',
    title: item.title,
    itemKey: item.key,
    stepName: `${step.name} / ${score.scorerId}`,
    phase: step.phase,
    phaseTitle: item.workflow.phases.find((phase) => phase.id === step.phase)?.title ?? step.phase,
    workflow: item.workflow.name,
    state: score.state === 'queued' ? 'running' : score.state,
    outcome: score.state === 'queued' ? 'queued' : score.score === null ? score.error : score.score.toFixed(2),
    failure: null,
    origin: 'engine',
    startedBy: 'Devyard',
    steer: null,
    agent: 'claude',
    model: 'opus',
    startedAt: score.startedAt,
    endedAt: score.endedAt,
    durationMs: 48_000,
    tokens: 18_400,
    costUsd: score.costUsd,
    artifacts: { images: 0, videos: 0, pullRequests: [] },
    score: score.score,
    promptFile: step.promptFile,
    scorerId: score.scorerId,
    scorable: false,
    scoring: false,
    batchRuns: 0,
  }));
}

function runOf(item: ItemDetail, step: StepView, index: number): RunView {
  const kind = kindOf(item, step);
  const origin = originOf(item, kind, index);
  const reported = step.kind === 'agent' && step.state !== 'running' && hasReportedUsage(step.usage);
  return {
    id: `${item.key}/${step.id}`,
    stepId: step.id,
    kind,
    title: item.title,
    itemKey: item.key,
    stepName: step.name,
    phase: step.phase,
    phaseTitle: kind === 'side' ? step.phase : (item.workflow.phases.find((phase) => phase.id === step.phase)?.title ?? step.phase),
    workflow: item.workflow.name,
    state: stateOf(item, step, index === item.steps.length - 1),
    outcome: step.outcome,
    failure: step.failure,
    origin,
    startedBy: origin === 'engine' ? 'Devyard' : 'Dana Reyes',
    steer: null,
    agent: step.agent,
    model: step.model,
    startedAt: step.startedAt,
    endedAt: step.endedAt,
    durationMs: stepDurationMs(step, Date.now()),
    tokens: reported ? step.usage.inputTokens + step.usage.outputTokens : null,
    costUsd: reported ? step.usage.costUsd : null,
    artifacts: {
      images: evidenceOf(item, step, 'image', IMAGE_FILE),
      videos: evidenceOf(item, step, 'video', VIDEO_FILE),
      pullRequests:
        kind === 'side'
          ? item.links.filter((link) => link.pullRequestUrl !== '').map((link) => ({ url: link.pullRequestUrl, label: link.pullRequestLabel }))
          : [],
    },
    score: averageOf(step),
    promptFile: step.promptFile,
    scorerId: '',
    scorable: step.scorable,
    scoring: step.scores.some((score) => score.state === 'queued' || score.state === 'running'),
    batchRuns: 0,
  };
}

export function runsOf(items: ItemDetail[], call: RouteCall): RunsResponse {
  const runs = items.flatMap((item) => item.steps.flatMap((step, index) => [runOf(item, step, index), ...scoreRunsOf(item, step)]));
  return selectRuns(runs, {
    state: RUN_STATES.find((state) => state === call.query.state) ?? 'all',
    kind: RUN_KINDS.find((kind) => kind === call.query.kind) ?? 'all',
    item: call.query.item ?? '',
    q: call.query.q ?? '',
    prompt: call.query.prompt ?? '',
    maxScore: call.query.maxScore === undefined || call.query.maxScore === '' ? null : Number(call.query.maxScore),
    unscored: call.query.unscored === 'true',
    cursor: call.query.cursor ?? '',
    limit: Number(call.query.limit ?? RUNS_PAGE) || RUNS_PAGE,
  });
}
