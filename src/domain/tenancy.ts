import type { AgentTools } from './agent-tools.ts';
import type { EnvironmentHooks, SandboxSettings } from './sandbox.ts';
import type { NotificationKind } from './notifications.ts';
import type { DeclaredProvider } from './providers.ts';
import type { PromptTuningSettings } from './prompt-tuning.ts';
import type { ReviewGuideSettings } from './review-guide.ts';
import type { ScoringSettings } from './scores.ts';

export const ROLES = ['owner', 'admin', 'member'] as const;

export type Role = (typeof ROLES)[number];

export interface Organization {
  id: string;
  slug: string;
  name: string;
}

export interface Team {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  settings: TeamSettings;
}

export interface User {
  id: string;
  email: string;
  name: string;
}

export type MembershipScope = { kind: 'organization'; organizationId: string } | { kind: 'team'; teamId: string };

export interface Membership {
  userId: string;
  scope: MembershipScope;
  role: Role;
}

export interface GateCheck {
  name: string;
  dir: string;
  command: string;
}

export interface Limits {
  parallelItems: number;
  agentTimeoutMinutes: number;
  quietAfterResultMinutes: number;
  removeWorktreeAfterDays: number;
  stallNoticeMinutes: number;
}

export interface Repository {
  name: string;
  cloneUrl: string;
  defaultBranch: string;
  copyFiles: string[];
  copyFrom: string;
}

export interface ScriptCommands {
  create: string[];
  attach: string[];
  prepare: string[];
  remove: string[];
}

export type ExecutorSettings =
  | ({ kind: 'script'; root: string } & ScriptCommands)
  | { kind: 'git-worktree'; root: string }
  | { kind: 'directory'; root: string };

export const EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

export type Effort = (typeof EFFORTS)[number];

export interface ModelChoice {
  model: string;
  effort: string;
}

export interface AgentProfile {
  name: string;
  provider: string;
  default: ModelChoice;
  fast: ModelChoice;
  models: string[];
  efforts: string[];
  declaredProvider: DeclaredProvider | null;
  tools: AgentTools;
  workerVariables: string[];
}

export interface AgentChoice {
  profile: string;
  model: string;
  effort: string;
}

export interface TeamSettings {
  workflowDir: string;
  promptRoot: string;
  homeDir: string;
  itemDocsDir: string;
  itemDocsFolder: string;
  itemRecordLine: string;
  codeHost: string;
  branchTemplate: string;
  repositories: Repository[];
  gate: GateCheck[];
  executor: ExecutorSettings;
  agents: AgentProfile[];
  defaultAgent: AgentChoice;
  limits: Limits;
  links: { label: string; url: string }[];
  notifiers: NotifierSettings[];
  sandbox: SandboxSettings;
  environment: EnvironmentHooks;
  scoring: ScoringSettings;
  promptTuning: PromptTuningSettings;
  reviewGuide: ReviewGuideSettings;
}

export interface NotifierSettings {
  id: string;
  kind: string;
  kinds: NotificationKind[];
  config: Record<string, unknown>;
}

export function unknownRepositories(team: Team, names: string[]): string[] {
  return names.filter((name) => !team.settings.repositories.some((repository) => repository.name === name));
}
