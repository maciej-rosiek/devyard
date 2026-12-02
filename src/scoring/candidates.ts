import { createHash } from 'node:crypto';
import type { Score, ScorerSettings } from '../domain/scores.ts';
import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import type { Step } from '../domain/steps.ts';

export interface Candidate {
  step: Step;
  scorer: ScorerSettings;
}

function sampled(stepId: string, scorer: ScorerSettings): boolean {
  if (scorer.sample >= 1) {
    return true;
  }
  const roll = createHash('sha256').update(`${stepId}:${scorer.id}`).digest().readUInt32BE(0) / 0xffffffff;
  return roll < scorer.sample;
}

function isFinishedAgentStep(step: Step): boolean {
  return step.kind === 'agent' && step.state !== 'running' && !step.summary.includes(STOPPED_STEP_SUMMARY);
}

export function scorable(step: Step): boolean {
  return isFinishedAgentStep(step) && step.promptFile !== '';
}

export function scoringCandidates(steps: Step[], scores: Score[], scorers: ScorerSettings[]): Candidate[] {
  const done = new Set(scores.map((score) => `${score.stepId}:${score.scorerId}`));
  return steps
    .filter(scorable)
    .toSorted((first, second) => first.startedAt.localeCompare(second.startedAt))
    .flatMap((step) =>
      scorers
        .filter(
          (scorer) =>
            (scorer.phases.length === 0 || scorer.phases.includes(step.phase)) && !done.has(`${step.id}:${scorer.id}`) && sampled(step.id, scorer),
        )
        .map((scorer) => ({ step, scorer })),
    );
}

export function scorersOf(step: Step, scorers: ScorerSettings[]): ScorerSettings[] {
  return isFinishedAgentStep(step) ? scorers.filter((scorer) => scorer.phases.length === 0 || scorer.phases.includes(step.phase)) : [];
}
