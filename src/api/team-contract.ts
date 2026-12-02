import type { NotificationKind } from '../domain/notifications.ts';
import type { FailureClass } from '../domain/steps.ts';
import type { AgentChoice } from '../domain/tenancy.ts';
import type { TriggerKind } from '../domain/triggers.ts';
import type { UsageTotals, WorkflowSummary } from './contract.ts';

export interface ActivityView {
  id: string;
  itemKey: string;
  itemTitle: string;
  kind: NotificationKind;
  text: string;
  read: boolean;
  createdAt: string;
}

export interface ActivityResponse {
  unread: number;
  waiting: number;
  notifications: ActivityView[];
}

export interface ReadActivityRequest {
  itemKey?: string;
}

export interface AnalyticsResponse {
  range: AnalyticsRange;
  totals: UsageTotals;
  previousTotals: UsageTotals;
  days: (UsageTotals & { day: string })[];
  byModel: (UsageTotals & { model: string; runtime: string })[];
  byWorkflow: (UsageTotals & { workflow: string })[];
  topItems: (UsageTotals & { key: string; title: string })[];
  errors: {
    byClass: { failure: FailureClass; count: number }[];
    recent: { itemKey: string; step: string; failure: FailureClass; reason: string; at: string }[];
  };
}

export const ANALYTICS_RANGES = ['1d', '7d', '30d', '90d'] as const;

export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export interface SourceView {
  id: string;
  kind: string;
  name: string;
  watches: {
    id: string;
    name: string;
    workflow: string;
    autoAccept: boolean;
    enabled: boolean;
    filter: Record<string, unknown>;
    lastPolledAt: string | null;
  }[];
}

export interface TriggerView {
  id: string;
  name: string;
  kind: TriggerKind;
  workflow: string;
  enabled: boolean;
  reachable: boolean;
  config: Record<string, unknown>;
  lastFiredAt: string | null;
  lastPolledAt: string | null;
  lastEventAt: string | null;
  problem: string;
}

export interface AgentFallback {
  model: string | null;
  effort: string | null;
}

export interface SettingsResponse {
  agent: AgentChoice;
  fallback: AgentFallback;
  profiles: { name: string; provider: string; models: string[]; efforts: string[]; available: boolean; canLogIn: boolean }[];
  mcpServers: { name: string; loggedIn: boolean }[];
  parallelItems: number;
  sources: SourceView[];
  triggers: TriggerView[];
  workflows: WorkflowSummary[];
  links: { label: string; url: string }[];
  sandbox: { kind: string; warnings: string[] };
}

export type { ProviderLoginState } from '../domain/providers.ts';

export interface ProviderLoginRequest {
  domain: string;
}

export interface SettingsRequest {
  agent?: AgentChoice;
  parallelItems?: number;
}
