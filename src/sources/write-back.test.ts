import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { SourceUpdates } from '../domain/work.ts';
import type { Phase } from '../domain/workflow.ts';
import type { SourceAdapter, SourceFacts, SourceIssue } from '../ports/source.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { createInboxService } from './inbox.ts';
import { registerSourceAdapter } from './registry.ts';
import { createWatchPoller } from './watch-poller.ts';
import { createSourceWriteBack } from './write-back.ts';

interface AppliedFacts {
  externalId: string;
  facts: SourceFacts;
}

const stores: Store[] = [];

afterEach(async () => {
  for (const store of stores.splice(0)) {
    await store.close();
  }
});

function registerRecordingAdapter(kind: string, failingCalls: number, polled: SourceIssue[] = []): AppliedFacts[] {
  const applied: AppliedFacts[] = [];
  let calls = 0;
  const adapter: SourceAdapter = {
    kind,
    poll: async () => polled,
    get: () => Promise.resolve(undefined),
    apply: async (_source, externalId, facts) => {
      calls += 1;
      if (calls <= failingCalls) {
        throw new Error('the tracker did not answer');
      }
      applied.push({ externalId, facts });
    },
    archiveStatus: () => '',
    promptValues: () => ({}),
    lanes: () => ({ order: [], open: [] }),
  };
  registerSourceAdapter(adapter);
  return applied;
}

const buildingPhase: Phase = { kind: 'done', id: 'building', title: 'Building', lane: 'working', sourceStatus: 'In Progress' };

async function storeWithMovedItem(sourceKind: string, updates: SourceUpdates = {}): Promise<Store> {
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  await store.intake.upsertSource({
    id: 'source-tracker',
    teamId: TEST_TEAM.id,
    kind: sourceKind,
    name: 'Tracker',
    config: {},
    updates,
    writeBack: { title: true, description: false },
  });
  const item = await store.work.createItem(
    newTestItem('ACME-174', {
      source: { sourceId: 'source-tracker', externalId: 'ACME-174', url: 'https://tracker.example/issue/ACME-174' },
    }),
  );
  await store.work.moveItem(item.id, buildingPhase.id, '');
  return store;
}

async function storeWithAcceptedIssue() {
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  await store.intake.upsertSource({
    id: 'source-renames',
    teamId: TEST_TEAM.id,
    kind: 'recording-rename',
    name: 'Tracker',
    config: {},
    updates: {},
    writeBack: { title: true, description: true },
  });
  await store.intake.upsertWatch({
    id: 'watch-backlog',
    teamId: TEST_TEAM.id,
    sourceId: 'source-renames',
    name: 'Backlog',
    filter: {},
    workflow: 'feature',
    autoAccept: true,
    enabled: true,
    pollMinutes: 15,
    lastPolledAt: null,
  });
  const poller = createWatchPoller({ store, inbox: createInboxService({ store, startPhaseOf: () => 'ready' }), autoAcceptUserId: 'local' });
  await poller.refresh(TEST_TEAM.id);
  const writeBack = createSourceWriteBack({ store, phaseOf: () => undefined });
  await writeBack.pass();
  const item = await store.work.itemByKey(TEST_TEAM.id, 'ACME-7');
  return { store, poller, writeBack, itemId: item?.id ?? '' };
}

describe('source write-back', () => {
  it('a move of an item sends the source status of the target phase once', async () => {
    // given
    const applied = registerRecordingAdapter('recording-move', 0);
    const store = await storeWithMovedItem('recording-move');
    const item = await store.work.itemByKey(TEST_TEAM.id, 'ACME-174');
    await store.work.moveItem(item?.id ?? '', 'gate', '');
    await store.work.moveItem(item?.id ?? '', buildingPhase.id, '');
    const writeBack = createSourceWriteBack({
      store,
      phaseOf: (_teamId, _workflow, phaseId) => (phaseId === buildingPhase.id ? buildingPhase : undefined),
    });

    // when
    await writeBack.pass();

    // then
    expect(applied).toEqual([{ externalId: 'ACME-174', facts: { status: 'In Progress' } }]);
  });

  it('a move sends the status of its own target phase, even when the item moved on to a phase without one', async () => {
    // given
    const applied = registerRecordingAdapter('recording-passing', 0);
    const store = await storeWithMovedItem('recording-passing');
    const [item] = await store.work.items(TEST_TEAM.id, { archived: false });
    await store.work.moveItem(item?.id ?? '', 'spec-review', '');
    const writeBack = createSourceWriteBack({
      store,
      phaseOf: (_teamId, _workflow, phaseId) => (phaseId === buildingPhase.id ? buildingPhase : undefined),
    });

    // when
    await writeBack.pass();

    // then
    expect(applied).toEqual([{ externalId: 'ACME-174', facts: { status: 'In Progress' } }]);
  });

  it('a source with updates asks first: a move to a done phase proposes its update, and an approval sends the status and the assignee', async () => {
    // given
    const applied = registerRecordingAdapter('recording-asks', 0);
    const store = await storeWithMovedItem('recording-asks', { done: { status: 'Ready for QA', assignee: 'qa@acme.example', ask: true } });
    const writeBack = createSourceWriteBack({ store, phaseOf: () => buildingPhase });
    await writeBack.pass();
    const asked = await store.work.itemByKey(TEST_TEAM.id, 'ACME-174');
    const itemId = asked?.id ?? '';

    // when
    await store.work.changeItem(
      itemId,
      { pendingSourceUpdate: null },
      { type: 'item.sourceUpdateApproved', itemId, status: 'Ready for QA', assignee: 'qa@acme.example' },
    );
    await writeBack.pass();

    // then
    expect(asked?.pendingSourceUpdate).toMatchObject({ moment: 'done', sourceName: 'Tracker', status: 'Ready for QA', assignee: 'qa@acme.example' });
    expect(applied).toEqual([{ externalId: 'ACME-174', facts: { status: 'Ready for QA', assignee: 'qa@acme.example' } }]);
  });

  it('a move with the answer of the person writes or skips the update at once, without a question', async () => {
    // given
    const applied = registerRecordingAdapter('recording-answers', 0);
    const store = await storeWithMovedItem('recording-answers', { done: { status: 'Done', assignee: 'qa@acme.example', ask: true } });
    const writeBack = createSourceWriteBack({ store, phaseOf: () => buildingPhase });
    await writeBack.pass();
    const item = await store.work.itemByKey(TEST_TEAM.id, 'ACME-174');
    await store.work.changeItem(item?.id ?? '', { pendingSourceUpdate: null }, null);

    // when
    await store.work.moveItem(item?.id ?? '', 'gate', '', 'skip');
    await store.work.moveItem(item?.id ?? '', buildingPhase.id, '', 'skip');
    await store.work.moveItem(item?.id ?? '', buildingPhase.id, '', 'apply');
    await writeBack.pass();

    // then
    expect((await store.work.itemByKey(TEST_TEAM.id, 'ACME-174'))?.pendingSourceUpdate).toBeNull();
    expect(applied).toEqual([{ externalId: 'ACME-174', facts: { status: 'Done', assignee: 'qa@acme.example' } }]);
  });

  it('a failed write-back is retried on the next pass', async () => {
    // given
    const applied = registerRecordingAdapter('recording-retry', 1);
    const store = await storeWithMovedItem('recording-retry');
    const writeBack = createSourceWriteBack({ store, phaseOf: () => buildingPhase });
    await writeBack.pass();

    // when
    await writeBack.pass();

    // then
    expect(applied).toEqual([{ externalId: 'ACME-174', facts: { status: 'In Progress' } }]);
    expect(await store.events.unhandledEvents('source-write-back', 10)).toEqual([]);
  });

  it('a rename in the source reaches the item, and only the field that a step result changed is sent back', async () => {
    // given
    const issue: SourceIssue = {
      externalId: 'ACME-7',
      url: 'https://tracker.example/issue/ACME-7',
      title: 'Old title',
      body: '',
      sourceStatus: 'Backlog',
      sourceUpdatedAt: null,
      properties: {},
    };
    const polled = [issue];
    const applied = registerRecordingAdapter('recording-rename', 0, polled);
    const { store, poller, writeBack, itemId } = await storeWithAcceptedIssue();
    polled[0] = { ...issue, title: 'Renamed in the tracker' };
    await poller.refresh(TEST_TEAM.id);
    const renamed = await store.work.item(itemId);

    // when
    await store.work.changeItem(itemId, { pendingAction: 'publish' }, { type: 'item.changed', itemId });
    await writeBack.pass();
    const sentBeforeResult = [...applied];
    await store.work.changeItem(itemId, { description: 'The spec of the step.' }, { type: 'item.changed', itemId, fields: ['description'] });
    await writeBack.pass();

    // then
    expect(renamed?.title).toBe('Renamed in the tracker');
    expect(sentBeforeResult).toEqual([]);
    expect(applied).toEqual([{ externalId: 'ACME-7', facts: { description: 'The spec of the step.' } }]);
  });
});
