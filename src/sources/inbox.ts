import { randomUUID } from 'node:crypto';
import { unknownRepositories } from '../domain/tenancy.ts';
import type { Team } from '../domain/tenancy.ts';
import { NO_TAKE_OVER, needsSourceRead, proposedItemKey } from '../domain/work.ts';
import type { CoveredIssue, InboxEntry, Item, SourceUpdateAnswer } from '../domain/work.ts';
import type { StatusLanes } from '../ports/source.ts';
import type { Store } from '../ports/store.ts';
import { sourceAdapterFor } from './registry.ts';
import { errorMessage } from '../shared/errors.ts';
import { manualSourceAdapter } from './manual.ts';
import { nextTeamItemKey } from './item-keys.ts';
import { pendingUpdateOf, startUpdateOf } from './source-updates.ts';

type StartPhaseOf = (teamId: string, workflow: string) => string;

interface InboxServiceDependencies {
  store: Store;
  startPhaseOf: StartPhaseOf;
}

interface ManualItemRequest {
  title: string;
  description: string;
  repositories: string[];
  workflow: string;
}

export interface AcceptOptions {
  withChildren: boolean;
  sourceUpdate?: SourceUpdateAnswer;
}

export interface InboxService {
  createManualItem(team: Team, userId: string, request: ManualItemRequest): Promise<Item>;
  accept(entryId: string, workflow: string, userId: string, options?: AcceptOptions): Promise<Item>;
  acceptSeveral(entryIds: string[], workflow: string, userId: string): Promise<Item[]>;
  read(entryId: string): Promise<InboxEntry>;
  lanes(teamId: string): Promise<StatusLanes>;
  dismiss(entryId: string): Promise<InboxEntry>;
  restore(entryId: string): Promise<InboxEntry>;
}

export function createInboxService({ store, startPhaseOf }: InboxServiceDependencies): InboxService {
  const readsInFlight = new Map<string, Promise<InboxEntry>>();
  async function entryOf(entryId: string): Promise<InboxEntry> {
    const entry = await store.intake.inboxEntry(entryId);
    if (!entry) {
      throw new Error(`the inbox entry ${entryId} does not exist`);
    }
    return entry;
  }

  async function itemOfTrackerKey(entry: InboxEntry): Promise<Item | undefined> {
    const key = proposedItemKey(entry);
    return key === undefined ? undefined : store.work.itemByKey(entry.teamId, key);
  }

  async function newItemKey(entry: InboxEntry): Promise<string> {
    return proposedItemKey(entry) ?? (await nextTeamItemKey(store, entry.teamId));
  }

  async function readFromSource(entryId: string): Promise<InboxEntry> {
    const entry = await entryOf(entryId);
    const source = await store.intake.source(entry.sourceId);
    if (!source) {
      throw new Error(`the source ${entry.sourceId} of the inbox entry ${entryId} does not exist`);
    }
    const readAt = new Date().toISOString();
    const issue = await sourceAdapterFor(source.kind).get(source, entry.externalId);
    return store.intake.saveInboxRead(entry.id, issue?.body ?? entry.body, issue?.comments ?? entry.comments, readAt);
  }

  function read(entryId: string): Promise<InboxEntry> {
    const running = readsInFlight.get(entryId);
    if (running) {
      return running;
    }
    const reading = readFromSource(entryId).finally(() => readsInFlight.delete(entryId));
    readsInFlight.set(entryId, reading);
    return reading;
  }

  async function withFullBody(entry: InboxEntry): Promise<InboxEntry> {
    if (!needsSourceRead(entry)) {
      return entry;
    }
    try {
      return await read(entry.id);
    } catch (error) {
      console.error(`problem: the source gave no description of ${entry.externalId}: ${errorMessage(error)}`);
      return entry;
    }
  }

  async function newChildrenOf(entry: InboxEntry): Promise<InboxEntry[]> {
    const entries = await store.intake.inbox(entry.teamId, ['new']);
    return entries.filter((candidate) => candidate.sourceId === entry.sourceId && candidate.parentId === entry.externalId);
  }

  async function accept(entryId: string, workflow: string, userId: string, options: AcceptOptions = { withChildren: false }): Promise<Item> {
    const entry = await entryOf(entryId);
    const acceptedItem = entry.itemId ? await store.work.item(entry.itemId) : undefined;
    const existingItem = acceptedItem ?? (await itemOfTrackerKey(entry));
    if (existingItem) {
      await store.intake.setInboxState(entry.id, 'accepted', existingItem.id);
      return existingItem;
    }
    const { title, body } = await withFullBody(entry);
    const source = await store.intake.source(entry.sourceId);
    const start = source ? startUpdateOf(source) : undefined;
    const children = options.withChildren ? await newChildrenOf(entry) : [];
    const item = await store.work.createItem({
      key: await newItemKey(entry),
      teamId: entry.teamId,
      workflow,
      phase: startPhaseOf(entry.teamId, workflow),
      title,
      description: withSubtaskList(body, children),
      repositories: [],
      branch: '',
      worktreeDir: '',
      worktreeKeptBecause: '',
      source: { sourceId: entry.sourceId, externalId: entry.externalId, url: entry.url },
      groupKey: entry.group?.key ?? '',
      coveredIssues: children.map(coveredIssueOf),
      takeOver: NO_TAKE_OVER,
      pullRequestFacts: [],
      counters: {},
      decisions: { open: 0, answered: 0, assumed: 0 },
      note: '',
      pendingAction: null,
      pendingSourceUpdate: source && start?.update.ask && options.sourceUpdate === undefined ? pendingUpdateOf(source, start) : null,
      proposedSplit: null,
      splitInto: null,
      splitFrom: null,
      lastSeenMessageId: '',
      archived: null,
      createdBy: userId,
    });
    await store.intake.setInboxState(entry.id, 'accepted', item.id);
    if (start?.update.ask && options.sourceUpdate === 'apply') {
      const { status, assignee } = start.update;
      await store.work.changeItem(item.id, {}, { type: 'item.sourceUpdateApproved', itemId: item.id, status, assignee });
    }
    for (const child of children) {
      await store.intake.setInboxState(child.id, 'accepted', item.id);
    }
    return item;
  }

  async function acceptSeveral(entryIds: string[], workflow: string, userId: string): Promise<Item[]> {
    const items: Item[] = [];
    for (const entryId of entryIds) {
      items.push(await accept(entryId, workflow, userId));
    }
    return items;
  }

  return {
    async createManualItem(team, userId, { title, description, repositories, workflow }) {
      const unknown = unknownRepositories(team, repositories);
      if (unknown.length > 0) {
        throw new Error(`the team ${team.slug} has no repository ${unknown.join(', ')}`);
      }
      const manual = (await store.intake.sources(team.id)).find((source) => source.kind === manualSourceAdapter.kind);
      if (!manual) {
        throw new Error(`Devyard has no manual source in the team ${team.slug}`);
      }
      const entry = await store.intake.upsertInboxEntry({
        teamId: team.id,
        sourceId: manual.id,
        watchId: null,
        externalId: randomUUID(),
        url: '',
        title,
        body: description,
        sourceStatus: '',
        sourceUpdatedAt: null,
        properties: {},
        issueKey: null,
        parentId: null,
        group: null,
        owner: null,
      });
      await store.intake.saveInboxRead(entry.id, description, [], new Date().toISOString());
      const item = await accept(entry.id, workflow, userId);
      return repositories.length === 0 ? item : store.work.changeItem(item.id, { repositories }, { type: 'item.changed', itemId: item.id });
    },

    accept,

    acceptSeveral,

    read,

    async lanes(teamId) {
      const lanesOfSources = (await store.intake.sources(teamId)).map((source) => sourceAdapterFor(source.kind).lanes(source));
      return {
        order: [...new Set(lanesOfSources.flatMap((lanes) => lanes.order))],
        open: [...new Set(lanesOfSources.flatMap((lanes) => lanes.open))],
        hidden: [...new Set(lanesOfSources.flatMap((lanes) => lanes.hidden ?? []))],
      };
    },

    async dismiss(entryId) {
      const entry = await entryOf(entryId);
      if (entry.state === 'accepted') {
        throw new Error(`the inbox entry ${entryId} is already an item`);
      }
      return store.intake.setInboxState(entry.id, 'dismissed', null);
    },

    async restore(entryId) {
      const entry = await entryOf(entryId);
      if (entry.state !== 'dismissed') {
        throw new Error(`the inbox entry ${entryId} is not dismissed`);
      }
      return store.intake.setInboxState(entry.id, 'new', null);
    },
  };
}

function coveredIssueOf(entry: InboxEntry): CoveredIssue {
  return { externalId: entry.externalId, url: entry.url, title: entry.title };
}

function withSubtaskList(description: string, children: InboxEntry[]): string {
  if (children.length === 0) {
    return description;
  }
  const lines = children.map((child) => `- ${child.issueKey ?? child.externalId}: ${child.title}${child.url === '' ? '' : ` (${child.url})`}`);
  return [description.trim(), '', '## Subtasks', '', ...lines].join('\n').trim();
}
