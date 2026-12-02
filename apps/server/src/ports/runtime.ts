import type { AgentProcess, FailureClass, Usage } from '../domain/steps.ts';
import type { AgentProfile } from '../domain/tenancy.ts';
import type { ItemSandbox } from './sandbox.ts';
import type { TurnEnd } from './session.ts';

export interface AgentRun {
  profile: AgentProfile;
  model: string;
  effort: string;
  workingDir: string;
  prompt: string;
  promptFile?: string;
  resumeSession?: string;
  sandbox?: ItemSandbox;
  logFile: string;
  timeoutMs: number;
  onOutput(at: string): void;
  onStarted?(process: AgentProcess): void;
  signal?: AbortSignal;
  detach?: AbortSignal;
  adopt?: AdoptedAgent;
  finishedWhen?: FinishedWhen;
}

export interface AdoptedAgent {
  process: AgentProcess | null;
  startedAt: string;
}

export interface FinishedWhen {
  resultFile: string;
  quietMs: number;
}

export interface ModelUsage {
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  costUsd: number | null;
}

export type PricedUsage = ModelUsage & Pick<Usage, 'costSource'>;

export interface LogUsageReport {
  usage: PricedUsage[];
  turns: number | null;
}

export interface AgentRunResult {
  exitCode: number;
  usage: PricedUsage[];
  turns: number | null;
  durationMs: number;
  failure: FailureClass | null;
  error: string;
}

export interface LiveSession {
  closing(): boolean;
  steer(text: string): void;
}

export interface StepTurns {
  live(session: LiveSession): void;
  afterTurns(lastTurn: TurnEnd): Promise<string | null>;
}

export interface AgentRuntime {
  kind: string;
  run(request: AgentRun): Promise<AgentRunResult>;
  runSession: ((request: AgentRun, turns: StepTurns) => Promise<AgentRunResult>) | null;
  activity(logFile: string): string[];
  usageOfLog(logFile: string): LogUsageReport;
  sessionOf(logFile: string): string;
}

export interface ChosenAgent {
  runtime: AgentRuntime;
  profile: AgentProfile;
  model: string;
  effort: string;
  timeoutMs: number;
  quietAfterResultMs: number;
}

export interface EnvironmentRequest {
  organizationSlug: string;
  teamSlug: string;
  itemKey: string;
  branch: string;
  repositories: string[];
  repositoryBranches: Record<string, string>;
}

export type Release = { removed: true } | { removed: false; reason: string };

export interface ReleaseOptions {
  force: boolean;
}

export interface Executor {
  kind: string;
  repositoryRoot: string | null;
  ensure(request: EnvironmentRequest): Promise<string>;
  release(worktreeDir: string, options: ReleaseOptions): Promise<Release>;
  fingerprint(worktreeDir: string, repositories: string[]): Promise<string>;
}
