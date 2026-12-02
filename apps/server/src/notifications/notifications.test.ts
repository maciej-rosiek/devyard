import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { slackNotifier } from '../notifiers/slack.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, newTestStep, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { loadWorkflows } from '../workflow/loader.ts';
import { createNotificationService } from './service.ts';

const workflows = loadWorkflows(fileURLToPath(new URL('../../../../example/teams/web/workflows', import.meta.url)));
const stores: Store[] = [];

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

describe('notifications', () => {
  it('notes the items that need a person, not the steps that need nobody, and sends them to Slack', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    stores.push(store);
    await seedTestTeam(store);
    await store.tenancy.upsertTeam({
      ...TEST_TEAM,
      settings: { ...TEST_TEAM.settings, notifiers: [{ id: 'team-slack', kind: 'slack', kinds: ['waiting'], config: { webhookEnv: 'SLACK_HOOK' } }] },
    });
    const item = await store.work.createItem(newTestItem('ACME-1', { workflow: 'delivery', phase: 'building' }));
    const posted: string[] = [];
    const fetchToSlack: typeof fetch = async (_url, init) => {
      posted.push(String(init?.body));
      return new Response('ok');
    };
    const service = createNotificationService({
      store,
      phaseOf: (_teamId, name, phaseId) => workflows.find((workflow) => workflow.name === name)?.phases.find((phase) => phase.id === phaseId),
      notifierFor: (settings) =>
        slackNotifier.create(settings.config, { env: { SLACK_HOOK: 'https://hooks.example.invalid/acme' }, fetch: fetchToSlack }),
      itemUrlOf: async () => 'https://devyard.example.invalid/acme/web/items/ACME-1',
      onProblem: (where, error) => {
        throw new Error(`${where}: ${String(error)}`);
      },
    });

    // when
    await store.work.moveItem(item.id, 'gate', '');
    const gate = await store.steps.startStep(newTestStep(item.id, { kind: 'command', phase: 'gate' }));
    await store.steps.finishStep(gate.id, { state: 'failed', failure: 'gate' });
    const build = await store.steps.startStep(newTestStep(item.id, { phase: 'building' }));
    await store.steps.finishStep(build.id, { state: 'failed', failure: 'auth', summary: ['The login of the agent expired.'] });
    await store.work.moveItem(item.id, 'code-review', '');
    await service.pass();
    const unread = await store.notifications.notificationsFor(TEST_TEAM.id, 'local', 10);
    await store.notifications.markRead('local', [unread[0]?.id ?? '']);

    // then
    const afterRead = await store.notifications.notificationsFor(TEST_TEAM.id, 'local', 10);
    expect(unread.map((notification) => [notification.kind, notification.text, notification.read])).toEqual([
      ['waiting', 'is ready for code review', false],
      ['failed', 'building failed (auth): The login of the agent expired.', false],
    ]);
    expect(afterRead.map((notification) => notification.read)).toEqual([true, false]);
    expect(posted).toEqual([
      JSON.stringify({ text: '*<https://devyard.example.invalid/acme/web/items/ACME-1|ACME-1>* ACME-1: is ready for code review' }),
    ]);
  });
});
