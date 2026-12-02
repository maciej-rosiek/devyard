import { LOW_SCORE } from '../domain/scores.ts';
import type { Score } from '../domain/scores.ts';
import type { PromptTuningSettings } from '../domain/prompt-tuning.ts';

export interface PromptVersionScores {
  promptFile: string;
  promptHash: string;
  scores: Score[];
  average: number;
  lowShare: number;
}

export function versionScores(scores: Score[], promptFile: string, promptHash: string): PromptVersionScores {
  const finished = scores.filter(
    (score) => score.promptFile === promptFile && score.promptHash === promptHash && score.state === 'finished' && score.score !== null,
  );
  const values = finished.map((score) => score.score ?? 0);
  return {
    promptFile,
    promptHash,
    scores: finished,
    average: values.length === 0 ? 1 : values.reduce((total, value) => total + value, 0) / values.length,
    lowShare: values.length === 0 ? 0 : values.filter((value) => value < LOW_SCORE).length / values.length,
  };
}

export function needsTuning(version: PromptVersionScores, settings: Pick<PromptTuningSettings, 'minRuns' | 'threshold'>): boolean {
  return version.scores.length >= settings.minRuns && (version.average < settings.threshold || version.lowShare > 1 - settings.threshold);
}
