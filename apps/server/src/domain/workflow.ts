export type Guard =
  | { kind: 'maxRounds'; counter: string; limit: number }
  | { kind: 'maxQuestions'; limit: number }
  | { kind: 'maxExpectedRounds'; limit: number }
  | { kind: 'noOpenDecisions' };

export interface Move {
  to: string;
  guards: Guard[];
  fallback: string;
  incrementCounter: string | null;
  resetCounters: string[];
}

export interface AgentPhase {
  kind: 'agent';
  id: string;
  title: string;
  lane: Lane;
  sourceStatus: string | null;
  prompt: string;
  fastAgent: boolean;
  counter: string | null;
  takeItemChanges: boolean;
  readsQuestions: boolean;
  keepsEvidence: boolean;
  usesEvidence: boolean;
  forbidsChanges: boolean;
  continuesSession: boolean;
  sandbox: string;
  outcomes: Record<string, Move>;
  otherwise: string;
}

export interface CommandPhase {
  kind: 'command';
  id: string;
  title: string;
  lane: Lane;
  sourceStatus: string | null;
  checks?: 'gate' | 'none';
  sandbox?: string;
  onPass: Move;
  onFail: Move;
}

export interface PersonAction {
  id: string;
  label: string;
  description: string;
  style: 'primary' | 'secondary' | 'danger';
  requiresText: boolean;
  to: string | null;
  runs: string | null;
  workflow?: string | null;
  resetCounters: string[];
}

export interface PersonPhase {
  kind: 'person';
  id: string;
  title: string;
  lane: Lane;
  sourceStatus: string | null;
  form: 'none' | 'questions' | 'session' | 'spec-review' | 'code-review';
  onMessage: string | null;
  actions: PersonAction[];
}

export interface InteractivePhase {
  kind: 'interactive';
  id: string;
  title: string;
  lane: Lane;
  sourceStatus: string | null;
  prompt: string;
  sandbox: string;
  actions: PersonAction[];
}

export interface DonePhase {
  kind: 'done';
  id: string;
  title: string;
  lane: Lane;
  sourceStatus: string | null;
}

export type Phase = AgentPhase | CommandPhase | PersonPhase | InteractivePhase | DonePhase;

export const SESSION_RECORD_FILE = 'session-record.md';

export const LANES = ['ready', 'working', 'waiting', 'review', 'done'] as const;

export type Lane = (typeof LANES)[number];

export const RUN_FAILED_STEP_AGAIN = 'run-failed-step-again';

export const SPLIT_SIDE_STEP = 'split';
export const MERGE_SIDE_STEP = 'merge';

export interface SideStep {
  id: string;
  prompt: string;
  fastAgent: boolean;
  usesEvidence: boolean;
  takeItemChanges: boolean;
  sandbox: string;
}

export interface Workflow {
  name: string;
  title: string;
  description: string;
  start: string;
  takeOver: string | null;
  phases: Phase[];
  sideSteps: SideStep[];
}
