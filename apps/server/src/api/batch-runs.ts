import type { Score } from '../domain/scores.ts';
import type { User } from '../domain/tenancy.ts';
import type { RunState, RunView } from './contract.ts';

function sumOf(values: (number | null)[]): number | null {
  const present = values.filter((value) => value !== null);
  return present.length === 0 ? null : present.reduce((total, value) => total + value, 0);
}

function stateOf(scores: Score[]): RunState {
  if (scores.some((score) => score.state === 'queued' || score.state === 'running')) {
    return 'running';
  }
  return scores.every((score) => score.state === 'failed') ? 'failed' : 'finished';
}

function batchRun(batchId: string, first: Score, scores: Score[], viewer: User, now: number): RunView {
  const finished = scores.filter((score) => score.score !== null);
  const ended = scores.map((score) => score.endedAt).filter((endedAt) => endedAt !== null);
  const state = stateOf(scores);
  const lastEnd = state === 'running' ? null : (ended.toSorted().at(-1) ?? null);
  const scoreValues = finished.map((score) => score.score).filter((value) => value !== null);
  const average = scoreValues.length === 0 ? null : scoreValues.reduce((total, value) => total + value, 0) / scoreValues.length;
  const tokens = sumOf(
    scores.map((score) => (score.inputTokens === null && score.outputTokens === null ? null : (score.inputTokens ?? 0) + (score.outputTokens ?? 0))),
  );
  return {
    id: batchId,
    stepId: first.stepId,
    kind: 'score',
    title: `Scored ${scores.length} runs`,
    itemKey: '',
    stepName: first.scorerId,
    phase: first.phase,
    phaseTitle: first.promptFile,
    workflow: '',
    state,
    outcome: state === 'running' ? 'scoring' : `${finished.length} of ${scores.length} scored`,
    failure: null,
    origin: first.requestedBy === null ? 'engine' : 'person',
    startedBy: first.requestedBy === null ? 'Devyard' : first.requestedBy === viewer.id ? viewer.name : first.requestedBy,
    steer: null,
    agent: first.agent,
    model: first.scorerModel,
    startedAt: first.startedAt,
    endedAt: lastEnd,
    durationMs: lastEnd === null ? now - Date.parse(first.startedAt) : Date.parse(lastEnd) - Date.parse(first.startedAt),
    tokens,
    costUsd: sumOf(scores.map((score) => score.costUsd)),
    artifacts: { images: 0, videos: 0, pullRequests: [] },
    score: average,
    promptFile: first.promptFile,
    scorerId: first.scorerId,
    scorable: false,
    scoring: false,
    batchRuns: scores.length,
  };
}

export function batchRuns(scores: Score[], viewer: User, now: number): RunView[] {
  const batches = new Map<string, Score[]>();
  for (const score of scores) {
    if (score.batchId !== null) {
      batches.set(score.batchId, [...(batches.get(score.batchId) ?? []), score]);
    }
  }
  return [...batches].flatMap(([batchId, members]) => {
    const [first] = members;
    return first === undefined ? [] : [batchRun(batchId, first, members, viewer, now)];
  });
}
