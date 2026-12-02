import type { Selectable } from 'kysely';
import type { StoredEvent } from '../domain/events.ts';
import type { Step, Usage } from '../domain/steps.ts';
import type { Membership, Team } from '../domain/tenancy.ts';
import type { InboxEntry, Item, Message, Source, SourceRef, Watch } from '../domain/work.ts';
import type {
  EventTable,
  InboxEntryTable,
  ItemTable,
  MembershipTable,
  MessageTable,
  SourceTable,
  StepTable,
  TeamTable,
  UsageTable,
  WatchTable,
} from './database.ts';
import { parseEnum, parseJson, toJson } from './json-columns.ts';

export function teamFromRow(row: TeamTable): Team {
  return { id: row.id, organizationId: row.organization_id, slug: row.slug, name: row.name, settings: parseJson.teamSettings(row.settings) };
}

export function membershipFromRow(row: MembershipTable): Membership {
  const role = parseEnum.role(row.role);
  return row.scope_kind === 'organization'
    ? { userId: row.user_id, role, scope: { kind: 'organization', organizationId: row.scope_id } }
    : { userId: row.user_id, role, scope: { kind: 'team', teamId: row.scope_id } };
}

export function itemFromRow(row: ItemTable): Item {
  return {
    id: row.id,
    key: row.key,
    teamId: row.team_id,
    workflow: row.workflow,
    phase: row.phase,
    title: row.title,
    description: row.description,
    repositories: parseJson.strings(row.repositories, 'items.repositories'),
    branch: row.branch,
    worktreeDir: row.worktree_dir,
    worktreeKeptBecause: row.worktree_kept_because,
    source:
      row.source_id === null
        ? null
        : {
            sourceId: row.source_id,
            externalId: row.source_external_id ?? '',
            url: row.source_url ?? '',
            ...(row.source_written_status === null ? {} : { writtenStatus: row.source_written_status }),
            ...sourceReportsOf(row.source_reports),
          },
    groupKey: row.group_key,
    coveredIssues: parseJson.coveredIssues(row.covered_issues),
    takeOver: parseJson.takeOver(row.take_over),
    pullRequestFacts: parseJson.pullRequestFacts(row.pull_request_facts),
    counters: parseJson.counters(row.counters),
    decisions: parseJson.decisionCounts(row.decisions),
    note: row.note,
    pendingAction: row.pending_action,
    pendingSourceUpdate: parseJson.pendingSourceUpdate(row.pending_source_update),
    proposedSplit: parseJson.proposedSplit(row.proposed_split),
    splitInto: parseJson.itemSplit(row.split_into),
    splitFrom: row.split_from,
    lastSeenMessageId: row.last_seen_message_id,
    archived: parseJson.archived(row.archived),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sourceReportsOf(text: string | null): Pick<SourceRef, 'reports'> {
  const reports = parseJson.sourceReports(text);
  return reports === null ? {} : { reports };
}

export function itemToRow(item: Item): ItemTable {
  return {
    id: item.id,
    key: item.key,
    team_id: item.teamId,
    workflow: item.workflow,
    phase: item.phase,
    title: item.title,
    description: item.description,
    repositories: toJson(item.repositories),
    branch: item.branch,
    worktree_dir: item.worktreeDir,
    worktree_kept_because: item.worktreeKeptBecause,
    source_id: item.source?.sourceId ?? null,
    source_external_id: item.source?.externalId ?? null,
    source_url: item.source?.url ?? null,
    source_written_status: item.source?.writtenStatus ?? null,
    source_reports: item.source?.reports === undefined ? null : toJson(item.source.reports),
    group_key: item.groupKey,
    covered_issues: toJson(item.coveredIssues),
    take_over: toJson(item.takeOver),
    pull_request_facts: toJson(item.pullRequestFacts),
    counters: toJson(item.counters),
    decisions: toJson(item.decisions),
    note: item.note,
    pending_action: item.pendingAction,
    pending_source_update: item.pendingSourceUpdate === null ? null : toJson(item.pendingSourceUpdate),
    proposed_split: item.proposedSplit === null ? null : toJson(item.proposedSplit),
    split_into: item.splitInto === null ? null : toJson(item.splitInto),
    split_from: item.splitFrom,
    last_seen_message_id: item.lastSeenMessageId,
    archived: item.archived === null ? null : toJson(item.archived),
    created_by: item.createdBy,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

export function messageFromRow(row: MessageTable): Message {
  return {
    id: row.id,
    itemId: row.item_id,
    author: parseEnum.author(row.author),
    userId: row.user_id,
    body: row.body,
    steer: row.steer === null ? null : parseJson.steer(row.steer),
    createdAt: row.created_at,
  };
}

export function stepFromRow(row: StepTable): Step {
  return {
    id: row.id,
    itemId: row.item_id,
    teamId: row.team_id,
    name: row.name,
    phase: row.phase,
    kind: parseEnum.stepKind(row.kind),
    round: row.round,
    agent: row.agent,
    model: row.model,
    effort: row.effort,
    state: parseEnum.stepState(row.state),
    outcome: row.outcome,
    failure: row.failure === null ? null : parseEnum.failure(row.failure),
    summary: parseJson.strings(row.summary, 'steps.summary'),
    reviewPoints: parseJson.strings(row.review_points, 'steps.review_points'),
    gate: parseJson.gateResults(row.gate),
    questions: parseJson.questions(row.questions),
    message: row.message,
    promptFile: row.prompt_file,
    promptHash: row.prompt_hash,
    dir: row.dir,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    lastOutputAt: row.last_output_at,
    process: row.process === null ? null : parseJson.agentProcess(row.process),
    sessionId: row.session_id,
    steeredBy: parseJson.strings(row.steered_by, 'steps.steered_by'),
  };
}

export function stepToRow(step: Step): StepTable {
  return {
    id: step.id,
    item_id: step.itemId,
    team_id: step.teamId,
    name: step.name,
    phase: step.phase,
    kind: step.kind,
    round: step.round,
    agent: step.agent,
    model: step.model,
    effort: step.effort,
    state: step.state,
    outcome: step.outcome,
    failure: step.failure,
    summary: toJson(step.summary),
    review_points: toJson(step.reviewPoints),
    gate: toJson(step.gate),
    questions: toJson(step.questions),
    message: step.message,
    prompt_file: step.promptFile,
    prompt_hash: step.promptHash,
    dir: step.dir,
    started_at: step.startedAt,
    ended_at: step.endedAt,
    last_output_at: step.lastOutputAt,
    process: step.process === null ? null : toJson(step.process),
    session_id: step.sessionId,
    steered_by: toJson(step.steeredBy),
  };
}

export function usageFromRow(row: UsageTable): Usage {
  return {
    id: row.id,
    stepId: row.step_id,
    itemId: row.item_id,
    teamId: row.team_id,
    userId: row.user_id,
    runtime: row.runtime,
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    cacheReadTokens: row.cache_read_tokens,
    cacheWriteTokens: row.cache_write_tokens,
    costUsd: row.cost_usd,
    costSource: parseEnum.costSource(row.cost_source),
    turns: row.turns,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

export function sourceFromRow(row: Selectable<SourceTable>): Source {
  return {
    id: row.id,
    teamId: row.team_id,
    kind: row.kind,
    name: row.name,
    config: parseJson.properties(row.config, 'sources.config'),
    updates: parseJson.sourceUpdates(row.updates),
    writeBack: parseJson.sourceWriteBack(row.write_back),
  };
}

export function watchFromRow(row: WatchTable): Watch {
  return {
    id: row.id,
    teamId: row.team_id,
    sourceId: row.source_id,
    name: row.name,
    filter: parseJson.properties(row.filter, 'watches.filter'),
    workflow: row.workflow,
    autoAccept: row.auto_accept === 1,
    enabled: row.enabled === 1,
    pollMinutes: row.poll_minutes,
    lastPolledAt: row.last_polled_at,
  };
}

export function inboxEntryFromRow(row: Selectable<InboxEntryTable>): InboxEntry {
  return {
    id: row.id,
    teamId: row.team_id,
    sourceId: row.source_id,
    watchId: row.watch_id,
    externalId: row.external_id,
    url: row.url,
    title: row.title,
    body: row.body,
    comments: parseJson.sourceComments(row.comments),
    sourceStatus: row.source_status,
    sourceUpdatedAt: row.source_updated_at,
    properties: parseJson.properties(row.properties, 'inbox_entries.properties'),
    issueKey: row.issue_key,
    parentId: row.parent_external_id,
    group: parseJson.issueGroup(row.issue_group),
    owner: row.owner === null ? null : parseEnum.owner(row.owner),
    state: parseEnum.inboxState(row.state),
    itemId: row.item_id,
    seenAt: row.seen_at,
    readAt: row.read_at,
    updatedAt: row.updated_at,
  };
}

export function eventFromRow(row: Selectable<EventTable>): StoredEvent {
  return { id: row.id, teamId: row.team_id, event: parseJson.event(row.payload), createdAt: row.created_at };
}
