export const SCORE_STATES = ['queued', 'running', 'finished', 'failed'] as const;

export type ScoreState = (typeof SCORE_STATES)[number];

export interface ScorerSettings {
  id: string;
  prompt: string;
  phases: string[];
  sample: number;
  profile: string;
  model: string;
  effort: string;
}

export interface ScoringSettings {
  enabled: boolean;
  scorers: ScorerSettings[];
  waitForFollowUpMinutes: number;
  batchSize: number;
}

export const DEFAULT_SCORING_BATCH = 8;

export const SCORING_OFF: ScoringSettings = { enabled: false, scorers: [], waitForFollowUpMinutes: 1440, batchSize: DEFAULT_SCORING_BATCH };

export interface ScoreCriterion {
  name: string;
  score: number;
  note: string;
}

export interface PromptIssue {
  quote: string;
  problem: string;
  suggestion: string;
}

export interface ScoreReport {
  score: number;
  criteria: ScoreCriterion[];
  summary: string;
  promptIssues: PromptIssue[];
}

export interface Score {
  id: string;
  stepId: string;
  itemId: string;
  teamId: string;
  scorerId: string;
  promptFile: string;
  promptHash: string;
  phase: string;
  model: string;
  state: ScoreState;
  score: number | null;
  criteria: ScoreCriterion[];
  summary: string;
  promptIssues: PromptIssue[];
  agent: string;
  scorerModel: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  durationMs: number | null;
  error: string;
  dir: string;
  startedAt: string;
  endedAt: string | null;
  requestedBy: string | null;
  batchId: string | null;
}

export const LOW_SCORE = 0.6;
