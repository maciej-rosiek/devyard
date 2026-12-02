import type { Score, ScorerSettings } from '../domain/scores.ts';
import type { Step } from '../domain/steps.ts';
import { scorersOf } from './candidates.ts';

export interface RequestedScore {
  step: Step;
  scorer: ScorerSettings;
  attempt: number;
}

interface RequestScope {
  steps: Step[];
  scores: Score[];
  scorers: ScorerSettings[];
}

export function requestedScores({ steps, scores, scorers }: RequestScope): RequestedScore[] {
  return steps.flatMap((step) =>
    scorersOf(step, scorers).flatMap((scorer) => {
      const earlier = scores.filter((score) => score.stepId === step.id && score.scorerId === scorer.id);
      return earlier.some((score) => score.state === 'queued' || score.state === 'running') ? [] : [{ step, scorer, attempt: earlier.length + 1 }];
    }),
  );
}
