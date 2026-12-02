import type { PromptIssue, ScoreCriterion, ScoreState } from '../domain/scores.ts';
import type { RunKind, RunState } from './contract.ts';

export interface ScoreView {
  id: string;
  scorerId: string;
  promptHash: string;
  requestedBy: string | null;
  state: ScoreState;
  score: number | null;
  criteria: ScoreCriterion[];
  summary: string;
  promptIssues: PromptIssue[];
  error: string;
  costUsd: number | null;
  startedAt: string;
  endedAt: string | null;
}

export interface ScoreQueuedResponse {
  queued: number;
  alreadyScoring: number;
}

export interface RunsScoreFilter {
  state: RunState | 'all';
  kind: RunKind | 'all';
  q: string;
  prompt: string;
  maxScore: number | null;
  unscored: boolean;
}

export type RunsScoreRequest = { stepIds: string[] } | { filter: RunsScoreFilter };

export interface ScoreGroupRow {
  key: string;
  label: string;
  runs: number;
  average: number;
  low: number;
  lastAt: string;
}

export interface PromptScoreRow extends ScoreGroupRow {
  promptFile: string;
  promptHash: string;
  firstAt: string;
}

export interface DayScoreRow {
  day: string;
  promptFile: string;
  runs: number;
  average: number;
}

export interface ScoresResponse {
  lowScore: number;
  prompts: PromptScoreRow[];
  phases: ScoreGroupRow[];
  models: ScoreGroupRow[];
  days: DayScoreRow[];
}
