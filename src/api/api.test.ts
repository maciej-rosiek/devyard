import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { User } from '../domain/tenancy.ts';
import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import { newTestItem, newTestStep, TEST_TEAM } from '../store/testing.ts';
import type { AnalyticsResponse, AttachmentView, BoardResponse, ItemCard, ItemDetail, RunsResponse } from './contract.ts';
import { apiOf, closeTestStores, seededStore, TEAM_PATH } from './fixtures/test-api.ts';
import { LOCAL_USER } from './index.ts';

afterEach(closeTestStores);

describe('devyard api', () => {
  it('a member creates an item and reads it on the board and as a detail', async () => {
    // given
    const api = apiOf(await seededStore());

    // when
    const created = await api.request(`${TEAM_PATH}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Show the site in the report header',
        description: 'The header lacks the site.',
        repositories: ['acme-web'],
        workflow: 'feature',
      }),
    });
    const board: BoardResponse = await (await api.request(`${TEAM_PATH}/board`)).json();
    const detail: ItemDetail = await (await api.request(`${TEAM_PATH}/items/WEB-F1`)).json();

    // then
    const card: ItemCard = await created.json();
    expect(created.status).toBe(201);
    expect(card).toMatchObject({ key: 'WEB-F1', phase: 'ready', lane: 'ready' });
    expect(board.workflows.map((workflow) => workflow.name)).toEqual(['feature']);
    expect(board.items.map((item) => item.title)).toEqual(['Show the site in the report header']);
    expect(detail).toMatchObject({
      key: 'WEB-F1',
      description: 'The header lacks the site.',
      repositories: ['acme-web'],
      phase: { id: 'ready', form: 'none' },
    });
  });

  it('a webhook with the right secret creates one item and ignores a repeat, and a wrong secret is rejected', async () => {
    // given
    const store = await seededStore();
    await store.triggers.upsertTrigger({
      id: `${TEST_TEAM.id}-crashes`,
      teamId: TEST_TEAM.id,
      kind: 'webhook',
      name: 'Crashes',
      workflow: 'feature',
      enabled: true,
      config: {
        secretEnv: 'DEVYARD_HOOK_SECRET',
        match: [{ path: 'level', equals: 'fatal' }],
        title: 'Crash: {body.error.message}',
        description: 'Seen {body.count} times.',
        dedupe: '{body.error.id}',
      },
    });
    const api = apiOf(store);
    const deliver = (secret: string) =>
      api.request('/api/hooks/acme/web/crashes', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-devyard-secret': secret },
        body: JSON.stringify({ level: 'fatal', count: 3, error: { id: 'E-1', message: 'The report export ran out of memory' } }),
      });

    // when
    const first = await deliver('hook-secret');
    const repeat = await deliver('hook-secret');
    const wrong = await deliver('guess');

    // then
    expect(first.status).toBe(201);
    expect(await repeat.json()).toEqual({ outcome: 'duplicate', item: 'WEB-F1' });
    expect(wrong.status).toBe(401);
    const items = await store.work.items(TEST_TEAM.id, { archived: false });
    expect(items.map((item) => [item.key, item.title, item.description, item.createdBy])).toEqual([
      ['WEB-F1', 'Crash: The report export ran out of memory', 'Seen 3 times.', `trigger:${TEST_TEAM.id}-crashes`],
    ]);
  });

  it('a member sends a screenshot with a message, and an upload of another team is refused', async () => {
    // given
    const store = await seededStore();
    await store.work.createItem(newTestItem('ACME-174'));
    const stranger: User = { id: 'stranger', email: 'stranger@devyard', name: 'Stranger' };
    await store.tenancy.upsertOrganization({ id: 'org-other', slug: 'other', name: 'Other' });
    await store.tenancy.upsertTeam({ ...TEST_TEAM, id: 'team-other', organizationId: 'org-other', slug: 'other' });
    await store.tenancy.upsertUser(stranger);
    await store.tenancy.setMembership({ userId: stranger.id, scope: { kind: 'team', teamId: 'team-other' }, role: 'owner' });
    const upload = (path: string, user: User, item: string) => {
      const form = new FormData();
      form.append('files', new File([new Uint8Array([137, 80, 78, 71])], 'Screen Shot 1.png', { type: 'image/png' }));
      form.append('item', item);
      return apiOf(store, user).request(`${path}/attachments`, { method: 'POST', body: form });
    };
    const send = (attachments: string[]) =>
      apiOf(store).request(`${TEAM_PATH}/items/ACME-174/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: '', attachments }),
      });

    // when
    const [own]: AttachmentView[] = await (await upload(TEAM_PATH, LOCAL_USER, 'ACME-174')).json();
    const [foreign]: AttachmentView[] = await (await upload('/api/orgs/other/teams/other', stranger, '')).json();
    if (!own || !foreign) {
      throw new Error('the uploads returned no attachment');
    }
    const sent = await send([own.id]);
    const refused = await send([foreign.id]);
    const file = await apiOf(store).request(`${TEAM_PATH}/attachments/${own.id}`);

    // then
    expect(sent.status).toBe(201);
    expect(await sent.json()).toMatchObject({ body: '', attachments: [{ id: own.id, name: 'Screen-Shot-1.png', mediaType: 'image/png', size: 4 }] });
    expect(refused.status).toBe(400);
    expect(file.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it('a member attaches a file larger than 25 MB', async () => {
    // given
    const store = await seededStore();
    await store.work.createItem(newTestItem('ACME-175'));
    const bytes = new Uint8Array(30 * 1024 * 1024).fill(7);
    const form = new FormData();
    form.append('files', new File([bytes], 'design-export.zip', { type: 'application/zip' }));
    form.append('item', 'ACME-175');

    // when
    const uploaded = await apiOf(store).request(`${TEAM_PATH}/attachments`, { method: 'POST', body: form });

    // then
    expect(uploaded.status).toBe(201);
    const [view]: AttachmentView[] = await uploaded.json();
    expect(view).toMatchObject({ name: 'design-export.zip', size: bytes.byteLength });
    const file = await apiOf(store).request(`${TEAM_PATH}/attachments/${view?.id ?? ''}`);
    expect((await file.arrayBuffer()).byteLength).toBe(bytes.byteLength);
  });

  it('a member of another team gets 404 on an item of this team', async () => {
    // given
    const store = await seededStore();
    await store.work.createItem(newTestItem('ACME-174'));
    const stranger: User = { id: 'stranger', email: 'stranger@devyard', name: 'Stranger' };
    await store.tenancy.upsertOrganization({ id: 'org-other', slug: 'other', name: 'Other' });
    await store.tenancy.upsertTeam({ ...TEST_TEAM, id: 'team-other', organizationId: 'org-other', slug: 'other' });
    await store.tenancy.upsertUser(stranger);
    await store.tenancy.setMembership({ userId: stranger.id, scope: { kind: 'team', teamId: 'team-other' }, role: 'owner' });

    // when
    const response = await apiOf(store, stranger).request(`${TEAM_PATH}/items/ACME-174`);

    // then
    expect(response.status).toBe(404);
  });

  it('the analytics of a range add up the recorded usage per model', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(newTestItem('ACME-174'));
    const step = await store.steps.startStep(newTestStep(item.id, { state: 'finished', endedAt: new Date().toISOString() }));
    const usage = {
      stepId: step.id,
      itemId: item.id,
      teamId: TEST_TEAM.id,
      userId: null,
      runtime: 'claude',
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costSource: 'reported' as const,
      turns: 3,
      durationMs: 1000,
    };
    await store.steps.recordUsage([
      { ...usage, model: 'opus', inputTokens: 1000, outputTokens: 200, costUsd: 1.5 },
      { ...usage, model: 'haiku', inputTokens: 500, outputTokens: 100, costUsd: 0.25 },
    ]);

    // when
    const analytics: AnalyticsResponse = await (await apiOf(store).request(`${TEAM_PATH}/analytics?range=7d`)).json();

    // then
    expect(analytics.totals).toMatchObject({ costUsd: 1.75, inputTokens: 1500, outputTokens: 300 });
    expect(analytics.byModel.map((row) => [row.model, row.costUsd])).toEqual([
      ['opus', 1.5],
      ['haiku', 0.25],
    ]);
    expect(analytics.topItems.map((row) => row.key)).toEqual(['ACME-174']);
    expect(analytics.days).toHaveLength(7);
  });
  it('the runs list shows every step of the team, newest first, with its state', async () => {
    // given
    const store = await seededStore();
    const first = await store.work.createItem(newTestItem('ACME-1'));
    const second = await store.work.createItem(newTestItem('ACME-2'));
    const at = (minute: number) => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
    await store.steps.startStep(newTestStep(first.id, { name: '01-specify', state: 'finished', startedAt: at(0), endedAt: at(5) }));
    await store.steps.startStep(
      newTestStep(first.id, { name: '02-specify', state: 'failed', summary: [STOPPED_STEP_SUMMARY], startedAt: at(6), endedAt: at(9) }),
    );
    await store.steps.startStep(newTestStep(first.id, { name: '03-specify', state: 'running', startedAt: at(10) }));
    await store.steps.startStep(
      newTestStep(second.id, { name: '01-gate', kind: 'command', state: 'failed', failure: 'gate', startedAt: at(12), endedAt: at(13) }),
    );

    // when
    const all: RunsResponse = await (await apiOf(store).request(`${TEAM_PATH}/runs`)).json();
    const failed: RunsResponse = await (await apiOf(store).request(`${TEAM_PATH}/runs?state=failed`)).json();

    // then
    expect(all.runs.map((run) => [run.itemKey, run.stepName, run.kind, run.state])).toEqual([
      ['ACME-2', '01-gate', 'gate', 'failed'],
      ['ACME-1', '03-specify', 'agent', 'running'],
      ['ACME-1', '02-specify', 'agent', 'cancelled'],
      ['ACME-1', '01-specify', 'agent', 'finished'],
    ]);
    expect(all.runs.at(-1)).toMatchObject({ origin: 'manual', durationMs: 300_000, costUsd: null });
    expect(all.counts).toMatchObject({ all: 4, failed: 1, running: 1, cancelled: 1, finished: 1 });
    expect(failed.runs.map((run) => run.stepName)).toEqual(['01-gate']);
  });

  it('a merge closes the chat session of each item it archives', async () => {
    // given
    const store = await seededStore();
    await store.work.createItem(newTestItem('ACME-1'));
    await store.work.createItem(newTestItem('ACME-2'));
    const closedChats: string[] = [];
    const api = apiOf(store, LOCAL_USER, closedChats);

    // when
    const merged = await api.request(`${TEAM_PATH}/items/merge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ keys: ['ACME-1', 'ACME-2'], into: 'ACME-1', comment: '' }),
    });

    // then
    expect(merged.status).toBe(200);
    expect(closedChats).toEqual(['ACME-2']);
  });
});
