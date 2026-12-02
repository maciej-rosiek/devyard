import type { StepView } from '@devyard/server/api/contract.ts';
import { totalTokens } from './format.ts';

type StepTiming = Pick<StepView, 'usage' | 'startedAt' | 'endedAt'>;
type StepRun = Pick<StepView, 'phase' | 'state' | 'startedAt'>;

export function hasReportedUsage(usage: StepView['usage']): boolean {
  return usage.models.length > 0 || usage.costUsd > 0 || usage.durationMs > 0 || totalTokens(usage) > 0;
}

export function stepDurationMs(step: StepTiming, now: number): number {
  if (step.usage.durationMs > 0) return step.usage.durationMs;
  const ended = step.endedAt === null ? now : Date.parse(step.endedAt);
  return Math.max(0, ended - Date.parse(step.startedAt));
}

export function itemDurationMs(steps: StepTiming[], now: number): number {
  return steps.reduce((total, step) => total + stepDurationMs(step, now), 0);
}

export function failuresOf(steps: StepRun[]): { open: number; passedLater: number } {
  const failed = steps.filter((step) => step.state === 'failed');
  const passedLater = failed.filter((failure) =>
    steps.some((later) => later.phase === failure.phase && later.state === 'finished' && Date.parse(later.startedAt) > Date.parse(failure.startedAt)),
  ).length;
  return { open: failed.length - passedLater, passedLater };
}
