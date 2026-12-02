import { z } from 'zod';
import { ASSIGN_TO_ME } from '../../domain/work.ts';
import type { Source, Watch } from '../../domain/work.ts';
import type { SourceAdapter, SourceFacts, SourceIssue } from '../../ports/source.ts';
import { configOf, linearSourceBasics } from './config.ts';
import { LinearError } from './graphql.ts';
import type { LinearGraphql } from './graphql.ts';
import { addsLabel, assigneeOf } from './prompts.ts';
import { linearWatchFilterSchema } from './schemas.ts';
import type { LinearWatchFilter } from './schemas.ts';

const MAX_POLLED_ISSUES = 500;
const PAGE_SIZE = 100;
const OPEN_STATUS_TYPES = ['backlog', 'unstarted'];

const ISSUE_FIELDS = `identifier title url updatedAt createdAt dueDate estimate priorityLabel
  state { name } assignee { name email } creator { name } project { name } labels { nodes { name } }`;

const POLL_QUERY = `query Poll($filter: IssueFilter, $after: String) {
  viewer { email }
  issues(filter: $filter, first: ${PAGE_SIZE}, after: $after, orderBy: updatedAt) {
    nodes { ${ISSUE_FIELDS} }
    pageInfo { hasNextPage endCursor }
  }
}`;

const READ_QUERY = `query Read($id: String!) {
  viewer { email }
  issue(id: $id) { ${ISSUE_FIELDS} description }
}`;

const UPDATE_TARGET_QUERY = `query UpdateTarget($id: String!, $label: String!, $assignee: String!, $findsAssignee: Boolean!) {
  viewer { id }
  issue(id: $id) { id state { name } assignee { id } labels { nodes { id name } } team { id states { nodes { id name } } } }
  issueLabels(filter: { name: { eqIgnoreCase: $label } }, first: 20) { nodes { id team { id } } }
  users(
    filter: { or: [{ name: { eqIgnoreCase: $assignee } }, { displayName: { eqIgnoreCase: $assignee } }, { email: { eqIgnoreCase: $assignee } }] }
    first: 2
  ) @include(if: $findsAssignee) { nodes { id } }
}`;

const UPDATE_MUTATION = `mutation Update($id: String!, $input: IssueUpdateInput!) {
  issueUpdate(id: $id, input: $input) { success }
}`;

const named = z.object({ name: z.string() });

const linearIssueSchema = z.object({
  identifier: z.string(),
  title: z.string(),
  url: z.string(),
  updatedAt: z.string(),
  createdAt: z.string(),
  dueDate: z.string().nullable(),
  estimate: z.number().nullable(),
  priorityLabel: z.string(),
  state: named,
  assignee: z.object({ name: z.string(), email: z.string() }).nullable(),
  creator: named.nullable(),
  project: named.nullable(),
  labels: z.object({ nodes: z.array(named) }),
});

type LinearIssue = z.infer<typeof linearIssueSchema>;

const viewerSchema = z.object({ email: z.string() });

const pollPageSchema = z.object({
  viewer: viewerSchema,
  issues: z.object({
    nodes: z.array(linearIssueSchema),
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
  }),
});

const readSchema = z.object({
  viewer: viewerSchema,
  issue: linearIssueSchema.extend({ description: z.string().nullable() }),
});

const identified = z.object({ id: z.string() });

const updateTargetSchema = z.object({
  viewer: identified,
  issue: z.object({
    id: z.string(),
    state: named,
    assignee: identified.nullable(),
    labels: z.object({ nodes: z.array(identified.extend({ name: z.string() })) }),
    team: z.object({ id: z.string(), states: z.object({ nodes: z.array(identified.extend({ name: z.string() })) }) }),
  }),
  issueLabels: z.object({ nodes: z.array(identified.extend({ team: identified.nullable() })) }),
  users: z.object({ nodes: z.array(identified) }).optional(),
});

const updateResultSchema = z.object({ issueUpdate: z.object({ success: z.boolean() }) });

export function createLinearApiSourceAdapter(linear: LinearGraphql): SourceAdapter {
  return {
    ...linearSourceBasics,

    async poll(source: Source, watch: Watch): Promise<SourceIssue[]> {
      const filter = issueFilter(configOf(source).team, linearWatchFilterSchema.parse(watch.filter));
      const issues: SourceIssue[] = [];
      let after: string | null = null;
      do {
        const page: z.output<typeof pollPageSchema> = await linear.request(POLL_QUERY, { filter, after }, pollPageSchema);
        issues.push(...page.issues.nodes.map((issue) => sourceIssueOf(issue, '', page.viewer.email)));
        after = page.issues.pageInfo.hasNextPage ? page.issues.pageInfo.endCursor : null;
      } while (after !== null && issues.length < MAX_POLLED_ISSUES);
      return issues;
    },

    async get(_source: Source, externalId: string): Promise<SourceIssue | undefined> {
      try {
        const { viewer, issue } = await linear.request(READ_QUERY, { id: externalId }, readSchema);
        return sourceIssueOf(issue, issue.description ?? '', viewer.email);
      } catch (error) {
        if (error instanceof LinearError && error.notFound) {
          return undefined;
        }
        throw error;
      }
    },

    async apply(source: Source, externalId: string, facts: SourceFacts): Promise<void> {
      const assignee = assigneeOf(facts);
      if (facts.status === undefined && assignee === undefined && facts.title === undefined && facts.description === undefined) {
        return;
      }
      const { label } = configOf(source);
      const variables = { id: externalId, label, assignee: assignee ?? '', findsAssignee: assignee !== undefined && assignee !== ASSIGN_TO_ME };
      const { viewer, issue, issueLabels, users } = await linear.request(UPDATE_TARGET_QUERY, variables, updateTargetSchema);
      const labelToAdd = addsLabel(facts, label) ? labelIdFor(issue.team.id, issueLabels.nodes) : undefined;
      const assigneeId = assignee === undefined ? undefined : assigneeIdFor(assignee, viewer.id, users?.nodes ?? []);
      const input = {
        ...(facts.status !== undefined && facts.status !== issue.state.name ? { stateId: stateIdFor(issue.team.states.nodes, facts.status) } : {}),
        ...(labelToAdd !== undefined && !issue.labels.nodes.some((existing) => existing.id === labelToAdd)
          ? { labelIds: [...issue.labels.nodes.map((existing) => existing.id), labelToAdd] }
          : {}),
        ...(assigneeId === undefined || assigneeId === issue.assignee?.id ? {} : { assigneeId }),
        ...(facts.title === undefined ? {} : { title: facts.title }),
        ...(facts.description === undefined ? {} : { description: facts.description }),
      };
      if (Object.keys(input).length === 0) {
        return;
      }
      const { issueUpdate } = await linear.request(UPDATE_MUTATION, { id: issue.id, input }, updateResultSchema);
      if (!issueUpdate.success) {
        throw new Error(`Linear did not update ${externalId}`);
      }
    },
  };
}

function issueFilter(sourceTeam: string, { team, statuses, labels, assignee }: LinearWatchFilter): Record<string, unknown> {
  return {
    team: { name: { eqIgnoreCase: team || sourceTeam } },
    state: statuses.length > 0 ? { name: { in: statuses } } : { type: { in: OPEN_STATUS_TYPES } },
    ...(labels.length > 0 ? { and: labels.map((name) => ({ labels: { some: { name: { eqIgnoreCase: name } } } })) } : {}),
    ...(assignee === '' ? {} : { assignee: { or: [{ name: { eqIgnoreCase: assignee } }, { email: { eqIgnoreCase: assignee } }] } }),
  };
}

function sourceIssueOf(issue: LinearIssue, body: string, viewerEmail: string): SourceIssue {
  return {
    externalId: issue.identifier,
    url: issue.url,
    title: issue.title,
    body,
    sourceStatus: issue.state.name,
    sourceUpdatedAt: issue.updatedAt,
    properties: {
      assignee: issue.assignee?.name ?? '',
      priority: issue.priorityLabel === 'No priority' ? '' : issue.priorityLabel,
      estimate: issue.estimate === null ? '' : `${issue.estimate} points`,
      labels: issue.labels.nodes.map((label) => label.name),
      project: issue.project?.name ?? '',
      createdBy: issue.creator?.name ?? '',
      createdAt: issue.createdAt,
      dueDate: issue.dueDate ?? '',
      assignedToViewer: issue.assignee !== null && issue.assignee.email === viewerEmail,
    },
  };
}

function stateIdFor(states: { id: string; name: string }[], status: string): string {
  const state = states.find((candidate) => candidate.name.toLowerCase() === status.toLowerCase());
  if (!state) {
    throw new Error(`the Linear team has no status "${status}"`);
  }
  return state.id;
}

function assigneeIdFor(assignee: string, viewerId: string, users: { id: string }[]): string {
  if (assignee === ASSIGN_TO_ME) {
    return viewerId;
  }
  const [user, other] = users;
  if (user === undefined) {
    throw new Error(`Linear has no person whose name, display name or email is "${assignee}"`);
  }
  if (other !== undefined) {
    throw new Error(`more than one person in Linear has the name, display name or email "${assignee}"`);
  }
  return user.id;
}

function labelIdFor(teamId: string, labels: { id: string; team: { id: string } | null }[]): string | undefined {
  return (labels.find((label) => label.team?.id === teamId) ?? labels.find((label) => label.team === null))?.id;
}
