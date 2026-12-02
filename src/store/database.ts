import type { Generated } from 'kysely';

interface OrganizationTable {
  id: string;
  slug: string;
  name: string;
}

export interface TeamTable {
  id: string;
  organization_id: string;
  slug: string;
  name: string;
  settings: string;
}

interface UserTable {
  id: string;
  email: string;
  name: string;
}

export interface MembershipTable {
  user_id: string;
  scope_kind: 'organization' | 'team';
  scope_id: string;
  role: string;
}

export interface SourceTable {
  id: string;
  team_id: string;
  kind: string;
  name: string;
  config: string;
  updates: Generated<string>;
  write_back: Generated<string>;
  position: Generated<number>;
}

export interface WatchTable {
  id: string;
  team_id: string;
  source_id: string;
  name: string;
  filter: string;
  workflow: string;
  auto_accept: number;
  enabled: number;
  poll_minutes: number;
  last_polled_at: string | null;
}

export interface InboxEntryTable {
  id: string;
  team_id: string;
  source_id: string;
  watch_id: string | null;
  external_id: string;
  url: string;
  title: string;
  body: string;
  comments: Generated<string>;
  source_status: string;
  source_updated_at: string | null;
  properties: string;
  issue_key: string | null;
  parent_external_id: string | null;
  issue_group: string | null;
  owner: string | null;
  state: string;
  item_id: string | null;
  seen_at: string;
  read_at: string | null;
  updated_at: string;
}

export interface ItemTable {
  id: string;
  key: string;
  team_id: string;
  workflow: string;
  phase: string;
  title: string;
  description: string;
  repositories: string;
  branch: string;
  worktree_dir: string;
  worktree_kept_because: string;
  pull_request_facts: string;
  source_id: string | null;
  source_external_id: string | null;
  source_url: string | null;
  source_written_status: string | null;
  source_reports: string | null;
  group_key: string;
  covered_issues: string;
  take_over: string;
  counters: string;
  decisions: string;
  note: string;
  pending_action: string | null;
  pending_source_update: string | null;
  proposed_split: string | null;
  split_into: string | null;
  split_from: string | null;
  last_seen_message_id: string;
  archived: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MessageTable {
  id: string;
  item_id: string;
  position: number;
  author: string;
  user_id: string | null;
  body: string;
  steer: string | null;
  created_at: string;
}

export interface StepTable {
  id: string;
  item_id: string;
  team_id: string;
  name: string;
  phase: string;
  kind: string;
  round: number;
  agent: string;
  model: string;
  effort: string;
  state: string;
  outcome: string;
  failure: string | null;
  summary: string;
  review_points: string;
  gate: string;
  questions: string;
  message: string;
  prompt_file: string;
  prompt_hash: string;
  dir: string;
  started_at: string;
  ended_at: string | null;
  last_output_at: string | null;
  process: string | null;
  session_id: string;
  steered_by: string;
}

export interface PromptProposalTable {
  id: string;
  team_id: string;
  prompt_file: string;
  base_hash: string;
  base_content: string;
  new_content: string;
  rationale: string;
  expected_effect: string;
  evidence: string;
  state: string;
  pull_request_url: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface PromptTuningTable {
  team_id: string;
  last_run_at: string;
}

export interface ScoreTable {
  id: string;
  step_id: string;
  item_id: string;
  team_id: string;
  scorer_id: string;
  prompt_file: string;
  prompt_hash: string;
  phase: string;
  model: string;
  state: string;
  score: number | null;
  criteria: string;
  summary: string;
  prompt_issues: string;
  agent: string;
  scorer_model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
  error: string;
  dir: string;
  started_at: string;
  ended_at: string | null;
  requested_by: string | null;
  batch_id: string | null;
}

export interface UsageTable {
  id: string;
  step_id: string;
  item_id: string;
  team_id: string;
  user_id: string | null;
  runtime: string;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  cost_usd: number | null;
  cost_source: string;
  turns: number | null;
  duration_ms: number | null;
  day: string;
  created_at: string;
}

export interface EventTable {
  id: Generated<number>;
  team_id: string;
  type: string;
  payload: string;
  created_at: string;
}

interface EventMarkTable {
  listener: string;
  event_id: number;
}

export interface TriggerTable {
  id: string;
  team_id: string;
  kind: string;
  name: string;
  workflow: string;
  enabled: number;
  config: string;
  state: string;
}

export interface AttachmentTable {
  id: string;
  team_id: string;
  item_id: string | null;
  message_id: string | null;
  chat: string | null;
  name: string;
  media_type: string;
  size: number;
  path: string;
  created_by: string;
  created_at: string;
}

export interface Database {
  organizations: OrganizationTable;
  teams: TeamTable;
  users: UserTable;
  memberships: MembershipTable;
  sources: SourceTable;
  watches: WatchTable;
  inbox_entries: InboxEntryTable;
  items: ItemTable;
  messages: MessageTable;
  steps: StepTable;
  usage: UsageTable;
  events: EventTable;
  event_marks: EventMarkTable;
  triggers: TriggerTable;
  scores: ScoreTable;
  prompt_proposals: PromptProposalTable;
  prompt_tunings: PromptTuningTable;
  attachments: AttachmentTable;
  notifications: NotificationTable;
  notification_reads: NotificationReadTable;
  leases: LeaseTable;
}

export interface LeaseTable {
  name: string;
  holder: string;
  host: string;
  pid: number;
  expires_at: string;
}

export interface NotificationTable {
  id: string;
  team_id: string;
  item_id: string;
  event_id: number;
  kind: string;
  text: string;
  created_at: string;
}

export interface NotificationReadTable {
  user_id: string;
  notification_id: string;
}

export type Dialect = 'postgres' | 'sqlite';
