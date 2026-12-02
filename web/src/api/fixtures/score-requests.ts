import type { ItemDetail, StepView } from '../../../../src/api/contract.ts';
import { score } from './builders.ts';

const SCORING_MS = 2500;

function requestedScore(step: StepView, now: string): StepView {
  const queued = score(`requested-${step.id}-${step.scores.length + 1}`, 0, now, {
    state: 'queued',
    score: null,
    costUsd: null,
    endedAt: null,
    requestedBy: 'local',
  });
  return { ...step, scores: [...step.scores, queued] };
}

function finishedScores(step: StepView, now: string): StepView {
  return {
    ...step,
    scores: step.scores.map((candidate) =>
      candidate.state === 'queued'
        ? {
            ...candidate,
            state: 'finished',
            score: 0.74,
            summary: 'Scored on request: the step followed its prompt, and one review point came back.',
            criteria: [
              { name: 'Followed the prompt', score: 0.85, note: 'Each step of the prompt is in the activity.' },
              { name: 'No rework', score: 0.6, note: 'The review asked for one more test.' },
            ],
            costUsd: 0.05,
            endedAt: now,
          }
        : candidate,
    ),
  };
}

export function withRequestedScoresOf(item: ItemDetail, stepIds: Set<string>): ItemDetail {
  const now = new Date().toISOString();
  return {
    ...item,
    steps: item.steps.map((step) => (step.scorable && stepIds.has(step.id) && !isScoring(step) ? requestedScore(step, now) : step)),
  };
}

export function withFinishedScores(item: ItemDetail): ItemDetail {
  const now = new Date().toISOString();
  return { ...item, steps: item.steps.map((step) => finishedScores(step, now)) };
}

export function isScoring(step: StepView): boolean {
  return step.scores.some((candidate) => candidate.state === 'queued' || candidate.state === 'running');
}

export const FIXTURE_SCORING_MS = SCORING_MS;
