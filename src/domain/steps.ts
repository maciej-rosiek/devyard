import type { PullRequestReport, SplitChild } from './work.ts';

export const STEP_STATES = ['running', 'finished', 'failed', 'cancelled'] as const;

export type StepState = (typeof STEP_STATES)[number];

export const FAILURE_CLASSES = ['auth', 'rate-limit', 'timeout', 'provider', 'runtime', 'agent', 'gate', 'other'] as const;

export type FailureClass = (typeof FAILURE_CLASSES)[number];

export const FAILED_OUTCOME = 'failed';

export const STOPPED_STEP_SUMMARY = 'Devyard stopped during this step.';

export const TRANSIENT_FAILURES: readonly FailureClass[] = ['rate-limit', 'provider'];

export const TRANSIENT_RETRIES = 6;

export class TransientAgentFailure extends Error {
  constructor(step: string, failure: FailureClass, attempt: number) {
    super(`the agent of ${step} failed with a ${failure} error; Devyard runs it again after a pause (attempt ${attempt} of ${TRANSIENT_RETRIES})`);
  }
}

export class AgentDetached extends Error {
  constructor() {
    super('Devyard stopped watching the agent; it keeps running and Devyard picks it up when it starts again');
  }
}

export const DAY_LENGTH = 'YYYY-MM-DD'.length;

export function dayOf(timestamp: string): string {
  return timestamp.slice(0, DAY_LENGTH);
}

export interface GateResult {
  name: string;
  passed: boolean;
  log: string;
}

export interface QuestionOption {
  key: string;
  text: string;
}

export interface Question {
  id: string;
  title: string;
  question: string;
  options: QuestionOption[];
  recommended: string;
  confidence: number;
  why: string;
}

export interface AgentProcess {
  group: number;
  host: string;
  leaderStart: string;
}

export interface Step {
  id: string;
  itemId: string;
  teamId: string;
  name: string;
  phase: string;
  kind: 'agent' | 'command';
  round: number;
  agent: string;
  model: string;
  effort: string;
  state: StepState;
  outcome: string;
  failure: FailureClass | null;
  summary: string[];
  reviewPoints: string[];
  gate: GateResult[];
  questions: Question[];
  message: string;
  promptFile: string;
  promptHash: string;
  dir: string;
  startedAt: string;
  endedAt: string | null;
  lastOutputAt: string | null;
  process: AgentProcess | null;
  sessionId: string;
  steeredBy: string[];
}

export interface Usage {
  id: string;
  stepId: string;
  itemId: string;
  teamId: string;
  userId: string | null;
  runtime: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  costUsd: number | null;
  costSource: 'reported' | 'estimated' | 'unknown';
  turns: number | null;
  durationMs: number | null;
  createdAt: string;
}

export interface StepResult {
  outcome: string;
  summary: string[];
  reviewPoints: string[];
  reason: string;
  expectedRounds: number;
  questions: number;
  message: string;
  title: string;
  description: string;
  repositories: string[];
  estimateHours: number | null;
  pullRequests: PullRequestReport[];
  split: SplitChild[];
}
