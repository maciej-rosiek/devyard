export const PROPOSAL_STATES = ['open', 'applied', 'rejected', 'superseded', 'failed'] as const;

export type ProposalState = (typeof PROPOSAL_STATES)[number];

export const APPLY_MODES = ['pull-request', 'write'] as const;

export type ApplyMode = (typeof APPLY_MODES)[number];

export interface PromptTuningSettings {
  enabled: boolean;
  cron: string;
  timeZone: string;
  minRuns: number;
  threshold: number;
  prompt: string;
  apply: ApplyMode;
  branchPrefix: string;
}

export const PROMPT_TUNING_OFF: PromptTuningSettings = {
  enabled: false,
  cron: '0 7 * * 1',
  timeZone: 'UTC',
  minRuns: 5,
  threshold: 0.7,
  prompt: 'tune-prompt.md',
  apply: 'pull-request',
  branchPrefix: 'devyard/prompt-',
};

export interface PromptProposal {
  id: string;
  teamId: string;
  promptFile: string;
  baseHash: string;
  baseContent: string;
  newContent: string;
  rationale: string;
  expectedEffect: string;
  evidence: string[];
  state: ProposalState;
  pullRequestUrl: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProposalReport {
  promptFile: string;
  newContent: string;
  rationale: string;
  expectedEffect: string;
  evidence: string[];
}
