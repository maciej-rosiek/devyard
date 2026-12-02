import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { Store } from '../ports/store.ts';
import { parseJson } from './json-columns.ts';
import { openStore } from './open-store.ts';
import { newTestItem, newTestStep, seedTestTeam } from './testing.ts';

const postgresUrl = process.env['DEVYARD_TEST_POSTGRES_URL'];

async function openPostgresStoreInFreshSchema(baseUrl: string): Promise<{ store: Store; dropSchema: () => Promise<void> }> {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: baseUrl });
  await admin.connect();
  await admin.query(`create schema ${schema}`);
  const url = new URL(baseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const store = await openStore(url.toString());
  return {
    store,
    dropSchema: async () => {
      await admin.query(`drop schema ${schema} cascade`);
      await admin.end();
    },
  };
}

const dialects = [
  { name: 'sqlite', open: async () => ({ store: await openStore('sqlite::memory:'), dropSchema: async () => {} }) },
  ...(postgresUrl === undefined ? [] : [{ name: 'postgres', open: () => openPostgresStoreInFreshSchema(postgresUrl) }]),
];

describe.each(dialects)('the $name store', ({ open }) => {
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) {
      await cleanup();
    }
  });

  async function openStoreOfTest(): Promise<Store> {
    const { store, dropSchema } = await open();
    cleanups.push(async () => {
      await store.close();
      await dropSchema();
    });
    return store;
  }

  it('keeps a team, moves an item with an event, and buckets the usage of a step', async () => {
    // given
    const store = await openStoreOfTest();
    const team = await seedTestTeam(store);
    await store.tenancy.upsertUser({ id: 'local', email: 'local@example.invalid', name: 'Local' });
    await store.tenancy.setMembership({ userId: 'local', scope: { kind: 'organization', organizationId: team.organizationId }, role: 'owner' });
    const item = await store.work.createItem(newTestItem('ACME-1', { title: 'Dark mode' }));
    const eventsBefore = await store.events.lastEventId();

    // when
    const moved = await store.work.moveItem(item.id, 'specifying', 'picked up');
    const step = await store.steps.startStep(newTestStep(item.id, { startedAt: '2026-11-11T10:00:00.000Z' }));
    await store.steps.finishStep(step.id, { state: 'finished', outcome: 'spec-ready', endedAt: '2026-11-11T10:05:00.000Z' });
    await store.steps.recordUsage([
      {
        stepId: step.id,
        itemId: item.id,
        teamId: team.id,
        userId: 'local',
        runtime: 'claude',
        model: 'claude-opus',
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadTokens: 5000,
        cacheWriteTokens: 300,
        costUsd: 1.25,
        costSource: 'reported',
        turns: 12,
        durationMs: 300000,
      },
    ]);
    const buckets = await store.steps.usageBuckets({ teamId: team.id, from: '2026-11-11', to: '2026-11-11T23:59:59.999Z' });
    const events = await store.events.eventsAfter(eventsBefore, 10);

    // then
    expect(await store.tenancy.teamBySlug('acme', 'web')).toEqual(team);
    expect(await store.tenancy.roleIn('local', team)).toBe('owner');
    expect(await store.work.itemByKey(team.id, 'ACME-1')).toEqual(moved);
    expect(moved.phase).toBe('specifying');
    expect(events.map(({ event }) => event)).toEqual([
      { type: 'item.moved', itemId: item.id, from: 'ready', to: 'specifying', note: 'picked up' },
      { type: 'step.started', itemId: item.id, stepId: step.id },
      { type: 'step.finished', itemId: item.id, stepId: step.id },
    ]);
    expect(buckets).toEqual([
      {
        day: '2026-11-11',
        runtime: 'claude',
        model: 'claude-opus',
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadTokens: 5000,
        cacheWriteTokens: 300,
        costUsd: 1.25,
        steps: 1,
        failedSteps: 0,
        durationMs: 300000,
        unreportedSteps: 0,
      },
    ]);
  });

  it('a listener gets each event it has not marked, also one older than a marked one', async () => {
    // given
    const store = await openStoreOfTest();
    await seedTestTeam(store);
    const item = await store.work.createItem(newTestItem('ACME-2'));
    await store.work.postMessage({ itemId: item.id, author: 'person', userId: null, body: 'Go' });
    const [, posted] = await store.events.unhandledEvents('write-back', 10);

    // when
    await store.events.markHandled('write-back', posted?.id ?? 0);
    await store.work.changeItem(item.id, { title: 'Renamed' }, { type: 'item.changed', itemId: item.id, fields: ['title'] });
    const unhandled = await store.events.unhandledEvents('write-back', 10);

    // then
    expect(unhandled.map(({ event }) => event)).toEqual([
      { type: 'item.created', itemId: item.id },
      { type: 'item.changed', itemId: item.id, fields: ['title'] },
    ]);
  });

  it('gives a lease to one holder, renews it, and lets another take it once it expires or is released', async () => {
    // given
    const store = await openStoreOfTest();
    const first = { id: 'first', host: 'host-a', pid: 101 };
    const second = { id: 'second', host: 'host-b', pid: 202 };
    const at = (seconds: number): Date => new Date(Date.UTC(2026, 10, 13, 10, 0, seconds));

    // when
    const taken = await store.leases.acquire('runner', first, 30_000, at(0));
    const refused = await store.leases.acquire('runner', second, 30_000, at(10));
    const renewed = await store.leases.acquire('runner', first, 30_000, at(20));
    const stillRefused = await store.leases.acquire('runner', second, 30_000, at(45));
    const takenOverAfterExpiry = await store.leases.acquire('runner', second, 30_000, at(50));
    const lostByFirst = await store.leases.acquire('runner', first, 30_000, at(55));
    await store.leases.release('runner', first.id);
    const keptAfterForeignRelease = await store.leases.acquire('runner', first, 30_000, at(56));
    await store.leases.release('runner', second.id);
    const takenAfterRelease = await store.leases.acquire('runner', first, 30_000, at(57));
    const takenOverFromGone = await store.leases.takeOver('runner', first.id, second, 30_000, at(58));
    const notTakenFromAnother = await store.leases.takeOver('runner', first.id, first, 30_000, at(59));

    // then
    expect(taken).toEqual({ holder: first, expiresAt: at(30).toISOString() });
    expect(refused.holder).toEqual(first);
    expect(renewed).toEqual({ holder: first, expiresAt: at(50).toISOString() });
    expect(stillRefused.holder).toEqual(first);
    expect(takenOverAfterExpiry).toEqual({ holder: second, expiresAt: at(80).toISOString() });
    expect(lostByFirst.holder).toEqual(second);
    expect(keptAfterForeignRelease.holder).toEqual(second);
    expect(takenAfterRelease).toEqual({ holder: first, expiresAt: at(87).toISOString() });
    expect(takenOverFromGone.holder).toEqual(second);
    expect(notTakenFromAnother.holder).toEqual(second);
  });
});

describe('a stored trigger state', () => {
  it('from before the pull request cursors keeps what was handled', () => {
    // given
    const url = 'https://github.com/acme/acme-web/pull/7';
    const stored = JSON.stringify({
      lastFiredAt: null,
      lastPolledAt: '2026-11-16T10:00:00.000Z',
      lastEventAt: null,
      problem: '',
      dedupe: {},
      handled: { 'item-1': ['note:c1', `checks:${url}:abc123`, `state:${url}:merged`] },
      seenPullRequests: [url],
    });

    // when
    const state = parseJson.triggerState(stored);

    // then
    expect(state.watched).toEqual({
      'item-1': {
        handledBefore: '2026-11-16T10:00:00.000Z',
        pullRequests: {
          [url]: {
            notesUpTo: '2026-11-16T10:00:00.000Z',
            notesAtNewest: [],
            reportedFailedChecksOf: 'abc123',
            reportedState: 'merged',
            updatedAt: '',
          },
        },
      },
    });
  });
});
