import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { slackNotifier } from '../notifiers/slack.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, newTestStep, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { createNotificationService } from './service.ts';
import { createStallWatch } from './stalls.ts';

const MINUTE_MS = 60_000;
const stores: Store[] = [];

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

function stepDirWithLog(root: string, name: string, quietSince: Date): string {
  const dir = join(root, name);
  mkdirSync(dir);
  writeFileSync(join(dir, 'agent.log'), 'working\n');
  utimesSync(join(dir, 'agent.log'), quietSince, quietSince);
  return dir;
}

describe('stalled agents', () => {
  it('notes once that a running agent printed nothing for the stall time, and sends it to Slack', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    await seedTestTeam(store);
    await store.tenancy.upsertTeam({
      ...TEST_TEAM,
      settings: { ...TEST_TEAM.settings, notifiers: [{ id: 'team-slack', kind: 'slack', kinds: ['stalled'], config: { webhookEnv: 'SLACK_HOOK' } }] },
    });
    const now = new Date();
    const runs = mkdtempSync(join(tmpdir(), 'devyard-stalls-'));
    const quiet = await store.work.createItem(newTestItem('ACME-12', { phase: 'building' }));
    const busy = await store.work.createItem(newTestItem('ACME-13', { phase: 'building' }));
    const startedAt = new Date(now.getTime() - 30 * MINUTE_MS).toISOString();
    await store.steps.startStep(
      newTestStep(quiet.id, {
        name: '02-build',
        phase: 'building',
        startedAt,
        dir: stepDirWithLog(runs, 'quiet', new Date(now.getTime() - 12 * MINUTE_MS)),
      }),
    );
    await store.steps.startStep(
      newTestStep(busy.id, {
        name: '02-build',
        phase: 'building',
        startedAt,
        dir: stepDirWithLog(runs, 'busy', new Date(now.getTime() - MINUTE_MS)),
      }),
    );
    const posted: string[] = [];
    const fetchToSlack: typeof fetch = async (_url, init) => {
      posted.push(String(init?.body));
      return new Response('ok');
    };
    const published: string[] = [];
    const watch = createStallWatch({ store, now: () => now, publish: (teamId) => published.push(teamId) });
    const service = createNotificationService({
      store,
      phaseOf: () => undefined,
      notifierFor: (settings) =>
        slackNotifier.create(settings.config, { env: { SLACK_HOOK: 'https://hooks.example.invalid/acme' }, fetch: fetchToSlack }),
      itemUrlOf: async () => '',
      onProblem: (where, error) => {
        throw new Error(`${where}: ${String(error)}`);
      },
    });

    // when
    await watch.pass();
    await watch.pass();
    await service.pass();

    // then
    const notes = await store.notifications.notificationsFor(TEST_TEAM.id, 'local', 10);
    expect(published).toEqual([TEST_TEAM.id]);
    expect(notes.map((note) => [note.itemId, note.kind, note.text])).toEqual([
      [quiet.id, 'stalled', 'the agent of 02-build has printed nothing for 12 minutes. Steer it or stop it.'],
    ]);
    expect(posted).toEqual([
      JSON.stringify({ text: '*ACME-12* ACME-12: the agent of 02-build has printed nothing for 12 minutes. Steer it or stop it.' }),
    ]);
  });
});
