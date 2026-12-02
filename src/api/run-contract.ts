import type { FailureClass } from '../domain/steps.ts';
import type { SteerMode } from '../domain/work.ts';

export const RUN_KINDS = ['agent', 'side', 'gate', 'score'] as const;

export type RunKind = (typeof RUN_KINDS)[number];

export const RUN_STATES = ['running', 'finished', 'failed', 'blocked', 'cancelled'] as const;

export type RunState = (typeof RUN_STATES)[number];

export const RUN_ORIGINS = ['inbox', 'manual', 'trigger', 'person', 'steer', 'engine'] as const;

export type RunOrigin = (typeof RUN_ORIGINS)[number];

export interface RunArtifacts {
  images: number;
  videos: number;
  pullRequests: { url: string; label: string }[];
}

export interface RunView {
  id: string;
  stepId: string;
  kind: RunKind;
  title: string;
  itemKey: string;
  stepName: string;
  phase: string;
  phaseTitle: string;
  workflow: string;
  state: RunState;
  outcome: string;
  failure: FailureClass | null;
  origin: RunOrigin;
  startedBy: string;
  steer: { mode: SteerMode; text: string } | null;
  agent: string;
  model: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  tokens: number | null;
  costUsd: number | null;
  artifacts: RunArtifacts;
  score: number | null;
  promptFile: string;
  scorerId: string;
  scorable: boolean;
  scoring: boolean;
  batchRuns: number;
}

export interface RunsQuery {
  state: RunState | 'all';
  kind: RunKind | 'all';
  item: string;
  q: string;
  prompt: string;
  maxScore: number | null;
  unscored: boolean;
  cursor: string;
  limit: number;
}

export interface RunsResponse {
  runs: RunView[];
  next: string | null;
  counts: Record<RunState | 'all', number>;
  scorable: number;
}
