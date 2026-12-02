import type { Score } from '../domain/scores.ts';
import type { ScoreView } from './score-contract.ts';

export function scoreView(score: Score): ScoreView {
  return {
    id: score.id,
    scorerId: score.scorerId,
    promptHash: score.promptHash,
    requestedBy: score.requestedBy,
    state: score.state,
    score: score.score,
    criteria: score.criteria,
    summary: score.summary,
    promptIssues: score.promptIssues,
    error: score.error,
    costUsd: score.costUsd,
    startedAt: score.startedAt,
    endedAt: score.endedAt,
  };
}

export function averageScore(scores: Score[]): number | null {
  const values = scores.flatMap((score) => (score.state === 'finished' && score.score !== null ? [score.score] : []));
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;
}
