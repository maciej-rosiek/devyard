import { unknownRepositories } from '../domain/tenancy.ts';
import type { Team } from '../domain/tenancy.ts';
import { NO_TAKE_OVER } from '../domain/work.ts';
import type { Archived, CoveredIssue, Item, SplitChild } from '../domain/work.ts';
import { MERGE_SIDE_STEP, SPLIT_SIDE_STEP } from '../domain/workflow.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { Store } from '../ports/store.ts';

interface ItemShapingDependencies {
  store: Store;
  teamOf(teamId: string): Promise<Team>;
  workflowOf(team: Team, name: string): Workflow;
  isWorking(itemId: string): boolean;
  wake(): void;
}

export function isFinished(item: Item, workflow: Workflow): boolean {
  return item.archived !== null || workflow.phases.some((phase) => phase.id === item.phase && phase.kind === 'done');
}

export class ItemShaping {
  private readonly deps: ItemShapingDependencies;

  constructor(deps: ItemShapingDependencies) {
    this.deps = deps;
  }

  async split(itemId: string, comment: string, userId: string): Promise<Item> {
    const { item, workflow } = await this.idleItem(itemId);
    requireSideStep(workflow, SPLIT_SIDE_STEP, 'split');
    if (item.splitInto !== null) {
      throw new Error(`${item.key} is split already`);
    }
    return this.runSideStep(item, SPLIT_SIDE_STEP, comment, userId);
  }

  async approveSplit(itemId: string, children: SplitChild[], userId: string): Promise<Item> {
    const { store } = this.deps;
    const { item, team, workflow } = await this.idleItem(itemId);
    if (item.splitInto !== null) {
      throw new Error(`${item.key} is split already`);
    }
    if (children.length < 2) {
      throw new Error('A split makes at least two items');
    }
    const unknown = unknownRepositories(
      team,
      children.flatMap((child) => child.repositories),
    );
    if (unknown.length > 0) {
      throw new Error(`the team ${team.slug} has no repository ${unknown.join(', ')}`);
    }
    const keys: string[] = [];
    for (const child of children) {
      const created = await store.work.createItem(childOf(item, workflow, child, await this.freeKey(item, keys.length + 1), userId));
      keys.push(created.key);
    }
    await store.work.postMessage({ itemId: item.id, author: 'devyard', userId: null, body: `Split into ${keys.join(', ')}.` });
    const parent = await store.work.changeItem(
      item.id,
      { proposedSplit: null, splitInto: { children: keys, at: new Date().toISOString() } },
      { type: 'item.changed', itemId: item.id },
    );
    this.deps.wake();
    return parent;
  }

  async discardSplit(itemId: string): Promise<Item> {
    const { store } = this.deps;
    const item = await this.itemOf(itemId);
    return store.work.changeItem(item.id, { proposedSplit: null }, { type: 'item.changed', itemId: item.id });
  }

  async merge(itemIds: string[], intoId: string, comment: string, userId: string): Promise<Item> {
    const { store } = this.deps;
    const into = await this.idleItem(intoId);
    requireSideStep(into.workflow, MERGE_SIDE_STEP, 'merge');
    const others = await Promise.all(itemIds.filter((itemId) => itemId !== intoId).map(async (itemId) => (await this.idleItem(itemId)).item));
    if (others.length === 0) {
      throw new Error('A merge needs at least two items');
    }
    const foreign = others.filter((other) => other.teamId !== into.item.teamId || other.splitInto !== null);
    if (foreign.length > 0) {
      throw new Error(`${foreign.map((other) => other.key).join(', ')} cannot be merged: another team, or split into items`);
    }
    for (const other of others) {
      const archived: Archived = { kind: 'dropped', note: `Merged into ${into.item.key}`, at: new Date().toISOString(), phase: other.phase };
      await store.work.changeItem(other.id, { archived }, { type: 'item.archived', itemId: other.id, sourceUpdate: 'skip' });
    }
    const coveredIssues = [...into.item.coveredIssues, ...others.flatMap(coveredBy)];
    await store.work.changeItem(into.item.id, { coveredIssues }, null);
    await store.work.postMessage({ itemId: into.item.id, author: 'devyard', userId: null, body: mergeMessage(into.item, others) });
    return this.runSideStep(into.item, MERGE_SIDE_STEP, comment, userId);
  }

  async completeSplit(parent: Item): Promise<boolean> {
    const { store } = this.deps;
    const split = parent.splitInto;
    if (split === null) {
      return false;
    }
    const team = await this.deps.teamOf(parent.teamId);
    const children = await Promise.all(split.children.map((key) => store.work.itemByKey(parent.teamId, key)));
    const finished = children.every((child) => child === undefined || isFinished(child, this.deps.workflowOf(team, child.workflow)));
    const done = this.deps.workflowOf(team, parent.workflow).phases.find((phase) => phase.kind === 'done');
    if (!finished || done === undefined || parent.phase === done.id) {
      return false;
    }
    await store.work.moveItem(parent.id, done.id, `Every item of the split is finished: ${split.children.join(', ')}`);
    return true;
  }

  private async runSideStep(item: Item, sideStep: string, comment: string, userId: string): Promise<Item> {
    const { store } = this.deps;
    const posted = comment.trim() === '' ? null : await store.work.postMessage({ itemId: item.id, author: 'person', userId, body: comment.trim() });
    const changed = await store.work.changeItem(
      item.id,
      { pendingAction: sideStep, lastSeenMessageId: posted?.id ?? item.lastSeenMessageId },
      { type: 'item.changed', itemId: item.id },
    );
    this.deps.wake();
    return changed;
  }

  private async freeKey(parent: Item, from: number): Promise<string> {
    for (let index = from; ; index += 1) {
      const key = `${parent.key}-${index}`;
      if ((await this.deps.store.work.itemByKey(parent.teamId, key)) === undefined) {
        return key;
      }
    }
  }

  private async itemOf(itemId: string): Promise<Item> {
    const item = await this.deps.store.work.item(itemId);
    if (!item) {
      throw new Error(`the item ${itemId} does not exist`);
    }
    return item;
  }

  private async idleItem(itemId: string): Promise<{ item: Item; team: Team; workflow: Workflow }> {
    const item = await this.itemOf(itemId);
    if (item.archived !== null) {
      throw new Error(`${item.key} is archived`);
    }
    if (item.pendingAction !== null || this.deps.isWorking(item.id)) {
      throw new Error(`Devyard works on ${item.key}; wait until the step ends`);
    }
    const team = await this.deps.teamOf(item.teamId);
    return { item, team, workflow: this.deps.workflowOf(team, item.workflow) };
  }
}

function requireSideStep(workflow: Workflow, sideStep: string, what: string): void {
  if (!workflow.sideSteps.some((step) => step.id === sideStep)) {
    throw new Error(`the workflow ${workflow.name} cannot ${what} items: it has no side step "${sideStep}"`);
  }
}

function childOf(parent: Item, workflow: Workflow, child: SplitChild, key: string, userId: string): Omit<Item, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    key,
    teamId: parent.teamId,
    workflow: workflow.name,
    phase: workflow.start,
    title: child.title,
    description: `${child.description.trim()}\n\nSplit from ${parent.key}: ${parent.title}`.trim(),
    repositories: child.repositories.length > 0 ? child.repositories : parent.repositories,
    branch: '',
    worktreeDir: '',
    worktreeKeptBecause: '',
    source: null,
    groupKey: parent.groupKey,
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
    splitFrom: parent.key,
    lastSeenMessageId: '',
    archived: null,
    createdBy: userId,
  };
}

function coveredBy(item: Item): CoveredIssue[] {
  const own = item.source === null || item.source.url === '' ? [] : [{ externalId: item.source.externalId, url: item.source.url, title: item.title }];
  return [...own, ...item.coveredIssues];
}

function mergeMessage(into: Item, others: Item[]): string {
  const parts = others.map((other) =>
    [`## ${other.key}: ${other.title}`, '', other.source?.url ? `Source: ${other.source.url}` : '', '', other.description.trim()]
      .filter((line, index, lines) => line !== '' || lines[index - 1] !== '')
      .join('\n'),
  );
  return [`Merge these items into ${into.key}. They are archived; their issues are covered by this item.`, '', ...parts].join('\n\n');
}
