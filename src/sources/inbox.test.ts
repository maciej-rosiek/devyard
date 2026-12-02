import { afterEach, describe, expect, it } from 'vite-plus/test';
import { needsSourceRead } from '../domain/work.ts';
import type { SourceIssue } from '../ports/source.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, NO_HIERARCHY, seedTestTeam, TEST_SOURCE, TEST_TEAM } from '../store/testing.ts';
import { createInboxService } from './inbox.ts';
import { registerSourceAdapter } from './registry.ts';
import { createWatchPoller } from './watch-poller.ts';

const stores: Store[] = [];

afterEach(async () => {
  for (const store of stores.splice(0)) {
    await store.close();
  }
});

async function openSeededStore(): Promise<Store> {
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  return store;
}

function seenIssue(externalId: string): SourceIssue {
  return {
    externalId,
    url: `https://tracker.example/issue/${externalId}`,
    title: 'Show the stuck assets',
    body: 'The cockpit lists the assets that stopped moving.',
    sourceStatus: 'Current Sprint',
    sourceUpdatedAt: null,
    properties: {},
  };
}

function seenEntry(externalId: string) {
  return { ...seenIssue(externalId), teamId: TEST_TEAM.id, sourceId: TEST_SOURCE.id, watchId: null, ...NO_HIERARCHY };
}

describe('inbox service', () => {
  it('accepting an inbox entry creates an item in the start phase of the workflow, linked to its source', async () => {
    // given
    const store = await openSeededStore();
    const entry = await store.intake.upsertInboxEntry(seenEntry('ACME-174'));
    const inbox = createInboxService({ store, startPhaseOf: (_teamId, workflow) => (workflow === 'triage' ? 'triaging' : 'ready') });

    // when
    const item = await inbox.accept(entry.id, 'triage', 'local');

    // then
    expect(item).toMatchObject({
      key: 'ACME-174',
      workflow: 'triage',
      phase: 'triaging',
      title: 'Show the stuck assets',
      description: 'The cockpit lists the assets that stopped moving.',
      source: { sourceId: TEST_SOURCE.id, externalId: 'ACME-174', url: 'https://tracker.example/issue/ACME-174' },
      createdBy: 'local',
    });
    expect(await store.intake.inboxEntry(entry.id)).toMatchObject({ state: 'accepted', itemId: item.id });
  });

  it('accepting a parent with its subtasks makes one item that covers the subtasks', async () => {
    // given
    const store = await openSeededStore();
    const parent = await store.intake.upsertInboxEntry(seenEntry('ACME-180'));
    const first = await store.intake.upsertInboxEntry({ ...seenEntry('ACME-181'), title: 'The export endpoint', parentId: 'ACME-180' });
    const second = await store.intake.upsertInboxEntry({ ...seenEntry('ACME-182'), title: 'The export button', parentId: 'ACME-180' });
    const inbox = createInboxService({ store, startPhaseOf: () => 'ready' });

    // when
    const item = await inbox.accept(parent.id, 'feature', 'local', { withChildren: true });

    // then
    expect(item.key).toBe('ACME-180');
    expect(item.coveredIssues.map((issue) => issue.externalId).toSorted()).toEqual(['ACME-181', 'ACME-182']);
    expect(item.description).toContain('## Subtasks');
    expect(await store.intake.inboxEntry(first.id)).toMatchObject({ state: 'accepted', itemId: item.id });
    expect(await store.intake.inboxEntry(second.id)).toMatchObject({ state: 'accepted', itemId: item.id });
  });

  it('an entry without a tracker key gets the next key of the team sequence', async () => {
    // given
    const store = await openSeededStore();
    await store.work.createItem(newTestItem('WEB-F4'));
    const entry = await store.intake.upsertInboxEntry(seenEntry('typed-in-1'));
    const inbox = createInboxService({ store, startPhaseOf: () => 'ready' });

    // when
    const item = await inbox.accept(entry.id, 'feature', 'local');

    // then
    expect(item.key).toBe('WEB-F5');
  });

  it('reading an entry stores the description and the comments of the source, and a later edit in the source asks for a new read', async () => {
    // given
    const store = await openSeededStore();
    const comment = { author: 'grace', createdAt: '2026-11-10T10:00:00.000Z', body: 'Keep the filters.', url: '' };
    registerSourceAdapter({
      kind: 'describing',
      poll: async () => [],
      get: async (_source, externalId) => ({ ...seenIssue(externalId), body: 'The description from the tracker.', comments: [comment] }),
      apply: async () => undefined,
      archiveStatus: () => '',
      promptValues: () => ({}),
      lanes: () => ({ order: [], open: [] }),
    });
    await store.intake.upsertSource({ ...TEST_SOURCE, id: 'source-describing', kind: 'describing', name: 'Tracker' });
    const seen = { ...seenEntry('ACME-180'), sourceId: 'source-describing', body: '', sourceUpdatedAt: '2026-11-10T09:00:00.000Z' };
    const entry = await store.intake.upsertInboxEntry(seen);
    const inbox = createInboxService({ store, startPhaseOf: () => 'ready' });

    // when
    const read = await inbox.read(entry.id);
    const edited = await store.intake.upsertInboxEntry({ ...seen, body: read.body, sourceUpdatedAt: '2999-01-01T00:00:00.000Z' });

    // then
    expect(read).toMatchObject({ body: 'The description from the tracker.', comments: [comment], readAt: expect.any(String) });
    expect(needsSourceRead(read)).toBe(false);
    expect(needsSourceRead(edited)).toBe(true);
  });

  it('a polled issue keeps its key, parent and group, and its item takes the key and the group of the issue', async () => {
    // given
    const store = await openSeededStore();
    const goal = { key: 'GOAL-7', title: 'Faster checkout', url: 'https://tracker.example/goal/7', open: true, rank: 0 };
    registerSourceAdapter({
      kind: 'nested',
      poll: async () => [
        { ...seenIssue('9001'), key: 'GOAL-7-2', parentId: '9000', group: goal, owner: 'you' },
        { ...seenIssue('9000'), key: 'GOAL-7-1', group: goal, owner: 'none' },
      ],
      get: async () => undefined,
      apply: async () => undefined,
      archiveStatus: () => '',
      promptValues: () => ({}),
      lanes: () => ({ order: [], open: [] }),
    });
    await store.intake.upsertSource({ ...TEST_SOURCE, id: 'source-nested', kind: 'nested', name: 'Tracker' });
    const watch = {
      id: 'watch-nested',
      teamId: TEST_TEAM.id,
      sourceId: 'source-nested',
      name: 'Goals',
      filter: {},
      workflow: 'feature',
      autoAccept: false,
      enabled: true,
      pollMinutes: 15,
      lastPolledAt: null,
    };
    await store.intake.upsertWatch(watch);
    const inbox = createInboxService({ store, startPhaseOf: () => 'ready' });
    await createWatchPoller({ store, inbox, autoAcceptUserId: 'local' }).refresh(TEST_TEAM.id);
    const child = (await store.intake.inbox(TEST_TEAM.id, ['new'])).find((entry) => entry.externalId === '9001');

    // when
    const item = await inbox.accept(child?.id ?? '', 'feature', 'local');

    // then
    expect(child).toMatchObject({ issueKey: 'GOAL-7-2', parentId: '9000', group: goal, owner: 'you' });
    expect(item).toMatchObject({ key: 'GOAL-7-2', groupKey: 'GOAL-7' });
  });
});
