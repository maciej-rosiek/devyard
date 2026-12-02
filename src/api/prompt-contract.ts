import type { ApplyMode, ProposalState } from '../domain/prompt-tuning.ts';

export interface PromptVersionView {
  hash: string;
  runs: number;
  average: number;
  low: number;
  firstAt: string;
  lastAt: string;
  current: boolean;
}

export interface ProposalEvidenceView {
  stepId: string;
  itemKey: string;
  stepName: string;
  score: number | null;
}

export interface ProposalView {
  id: string;
  promptFile: string;
  baseHash: string;
  state: ProposalState;
  rationale: string;
  expectedEffect: string;
  evidence: ProposalEvidenceView[];
  pullRequestUrl: string;
  note: string;
  diff: string;
  words: { before: number; after: number };
  createdAt: string;
  updatedAt: string;
}

export interface PromptView {
  promptFile: string;
  currentHash: string;
  exists: boolean;
  versions: PromptVersionView[];
  proposals: ProposalView[];
  needsTuning: boolean;
  tuning: boolean;
}

export interface PromptsResponse {
  tuning: { enabled: boolean; scoring: boolean; apply: ApplyMode; cron: string; minRuns: number; threshold: number };
  prompts: PromptView[];
}

export interface TuneRequest {
  promptFile: string;
}

export interface TuneResponse {
  proposalId: string | null;
  message: string;
}

export interface RejectProposalRequest {
  note: string;
}
