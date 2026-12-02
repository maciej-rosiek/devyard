import { LOW_SCORE } from '../domain/scores.ts';
import type { Score } from '../domain/scores.ts';
import { dayOf } from '../domain/steps.ts';
import type { DayScoreRow, PromptScoreRow, ScoreGroupRow, ScoresResponse } from './score-contract.ts';

type FinishedScore = Score & { score: number };

function finished(scores: Score[]): FinishedScore[] {
  return scores.flatMap((score) => (score.state === 'finished' && score.score !== null ? [{ ...score, score: score.score }] : []));
}

function grouped(scores: FinishedScore[], keyOf: (score: FinishedScore) => string): Map<string, FinishedScore[]> {
  const groups = new Map<string, FinishedScore[]>();
  for (const score of scores) {
    groups.set(keyOf(score), [...(groups.get(keyOf(score)) ?? []), score]);
  }
  return groups;
}

function groupRow(key: string, label: string, scores: FinishedScore[]): ScoreGroupRow {
  return {
    key,
    label,
    runs: scores.length,
    average: scores.reduce((total, score) => total + score.score, 0) / scores.length,
    low: scores.filter((score) => score.score < LOW_SCORE).length,
    lastAt:
      scores
        .map((score) => score.startedAt)
        .toSorted()
        .at(-1) ?? '',
  };
}

function byWorst(first: ScoreGroupRow, second: ScoreGroupRow): number {
  return first.average - second.average || second.runs - first.runs;
}

export function scoreSummary(scores: Score[]): ScoresResponse {
  const done = finished(scores);
  const prompts: PromptScoreRow[] = [...grouped(done, (score) => `${score.promptFile}@${score.promptHash}`)].map(([key, group]) => {
    const [first] = group;
    return {
      ...groupRow(key, first?.promptFile ?? key, group),
      promptFile: first?.promptFile ?? '',
      promptHash: first?.promptHash ?? '',
      firstAt: group.map((score) => score.startedAt).toSorted()[0] ?? '',
    };
  });
  const days: DayScoreRow[] = [...grouped(done, (score) => `${dayOf(score.startedAt)}|${score.promptFile}`)].map(([key, group]) => {
    const row = groupRow(key, key, group);
    return { day: key.split('|')[0] ?? '', promptFile: group[0]?.promptFile ?? '', runs: row.runs, average: row.average };
  });
  return {
    lowScore: LOW_SCORE,
    prompts: prompts.toSorted(byWorst),
    phases: [...grouped(done, (score) => score.phase)].map(([key, group]) => groupRow(key, key, group)).toSorted(byWorst),
    models: [...grouped(done, (score) => score.model || 'default')].map(([key, group]) => groupRow(key, key, group)).toSorted(byWorst),
    days: days.toSorted((first, second) => first.day.localeCompare(second.day) || first.promptFile.localeCompare(second.promptFile)),
  };
}
