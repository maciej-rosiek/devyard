import { NO_TAKE_OVER } from '../domain/work.ts';
import type { Item } from '../domain/work.ts';
import { TRIGGER_CREATOR_PREFIX } from '../domain/triggers.ts';
import type { Trigger } from '../domain/triggers.ts';
import type { Team } from '../domain/tenancy.ts';
import { nextTeamItemKey } from '../sources/index.ts';
import { workflowOf } from '../workflow/index.ts';
import type { TriggerDependencies } from './deps.ts';

const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;

export interface TriggeredItemRequest {
  title: string;
  description: string;
  key: string;
}

async function keyOf({ store }: TriggerDependencies, teamId: string, proposed: string): Promise<string> {
  const key = proposed.trim();
  if (KEY.test(key) && (await store.work.itemByKey(teamId, key)) === undefined) {
    return key;
  }
  return nextTeamItemKey(store, teamId);
}

export async function createTriggeredItem(deps: TriggerDependencies, team: Team, trigger: Trigger, request: TriggeredItemRequest): Promise<Item> {
  const workflow = workflowOf(deps.workflowsOf(team), trigger.workflow);
  const item = await deps.store.work.createItem({
    key: await keyOf(deps, team.id, request.key),
    teamId: team.id,
    workflow: workflow.name,
    phase: workflow.start,
    title: request.title.trim() || trigger.name,
    description: request.description,
    repositories: [],
    branch: '',
    worktreeDir: '',
    worktreeKeptBecause: '',
    source: null,
    groupKey: '',
    coveredIssues: [],
    takeOver: NO_TAKE_OVER,
    pullRequestFacts: [],
    counters: {},
    decisions: { open: 0, answered: 0, assumed: 0 },
    note: '',
    pendingAction: null,
    pendingSourceUpdate: null,
    proposedSplit: null,
    splitInto: null,
    splitFrom: null,
    lastSeenMessageId: '',
    archived: null,
    createdBy: `${TRIGGER_CREATOR_PREFIX}${trigger.id}`,
  });
  deps.publish(team.id);
  return item;
}
