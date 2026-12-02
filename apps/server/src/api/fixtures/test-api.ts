import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAttachmentService } from '../../attachments/index.ts';
import type { AttachmentService } from '../../attachments/index.ts';
import { agentFor, sessionFor } from '../../agents/index.ts';
import { itemCommands } from '../../app/index.ts';
import { directoryExecutor } from '../../executors/directory.ts';
import { createInboxService } from '../../sources/index.ts';
import { createPromptTuning } from '../../prompt-tuning/index.ts';
import { createTriggerService } from '../../triggers/index.ts';
import { WorkflowRunner } from '../../workflow/index.ts';
import type { User } from '../../domain/tenancy.ts';
import type { Workflow } from '../../domain/workflow.ts';
import type { EventBus } from '../../ports/source.ts';
import type { Store } from '../../ports/store.ts';
import { openStore } from '../../store/index.ts';
import { seedTestTeam, TEST_TEAM } from '../../store/testing.ts';
import type { ApiDeps } from '../deps.ts';
import { codeHostFor } from '../../code-hosts/index.ts';
import { createApi, LOCAL_USER, localAuthenticator } from '../index.ts';

export const TEAM_PATH = '/api/orgs/acme/teams/web';

const FEATURE: Workflow = {
  name: 'feature',
  title: 'Feature',
  description: 'Specify, build and review a change',
  start: 'ready',
  takeOver: null,
  phases: [
    {
      kind: 'agent',
      id: 'ready',
      title: 'Ready',
      lane: 'ready',
      sourceStatus: null,
      prompt: 'specify.md',
      fastAgent: false,
      counter: null,
      takeItemChanges: false,
      readsQuestions: false,
      keepsEvidence: false,
      usesEvidence: false,
      forbidsChanges: false,
      continuesSession: false,
      sandbox: '',
      outcomes: {},
      otherwise: 'done',
    },
    { kind: 'done', id: 'done', title: 'Done', lane: 'done', sourceStatus: null },
  ],
  sideSteps: [{ id: 'merge', prompt: 'merge.md', fastAgent: false, usesEvidence: false, takeItemChanges: false, sandbox: '' }],
};

const stores: Store[] = [];

export async function closeTestStores(): Promise<void> {
  for (const store of stores.splice(0)) {
    await store.close();
  }
}

const quietBus: EventBus = { publish: () => undefined, subscribe: () => () => undefined };

export async function seededStore(): Promise<Store> {
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  await store.tenancy.upsertUser(LOCAL_USER);
  await store.tenancy.setMembership({ userId: LOCAL_USER.id, scope: { kind: 'team', teamId: TEST_TEAM.id }, role: 'member' });
  return store;
}

function runnerOf(store: Store, attachments: AttachmentService): WorkflowRunner {
  return new WorkflowRunner({
    store,
    sessionOf: sessionFor,
    attachToMessage: async (team, item, messageId, ids) =>
      attachments.attachToItem(team, item, await attachments.usable(team, ids, item.id), messageId),
    agentFor: (team, options) => agentFor(team, team.settings.defaultAgent, options),
    parallelItemsOf: (team) => team.settings.limits.parallelItems,
    executorFor: () => directoryExecutor(tmpdir()),
    codeHostFor: (team) => codeHostFor(team.settings.codeHost),
    workflowsOf: () => [FEATURE],
    runsDir: tmpdir(),
    pollMs: 1000,
    now: () => new Date(),
  });
}

const HOOK_ENV = { DEVYARD_HOOK_SECRET: 'hook-secret' };

export function apiOf(store: Store, user: User = LOCAL_USER, closedChats: string[] = []) {
  const attachments = createAttachmentService({ store, runsDir: mkdtempSync(join(tmpdir(), 'devyard-attachments-')) });
  const runner = runnerOf(store, attachments);
  const triggers = createTriggerService({
    store,
    env: HOOK_ENV,
    codeHostFor: (team) => codeHostFor(team.settings.codeHost),
    workflowsOf: () => [FEATURE],
    isWorkingOn: (itemId) => runner.isWorkingOn(itemId),
    publish: () => undefined,
    now: () => new Date(),
  });
  const promptTuning = createPromptTuning({
    store,
    agentFor: (team) => agentFor(team, team.settings.defaultAgent, { fast: false }),
    codeHostFor: (team) => codeHostFor(team.settings.codeHost),
    runsDir: tmpdir(),
    now: () => new Date(),
    onProblem: () => undefined,
  });
  const deps: ApiDeps = {
    store,
    bus: quietBus,
    authenticator: user === LOCAL_USER ? localAuthenticator : { mode: 'off', authenticate: async () => user },
    workflows: { workflowsOf: async () => [FEATURE] },
    items: itemCommands(createInboxService({ store, startPhaseOf: () => FEATURE.start }), runner),
    attachments,
    inbox: {
      refresh: async () => undefined,
      accept: async () => Promise.reject(new Error('no inbox')),
      acceptSeveral: async () => Promise.reject(new Error('no inbox')),
      dismiss: async () => undefined,
      restore: async () => undefined,
      read: async () => undefined,
      lanes: async () => ({ order: [], open: [] }),
    },
    chats: {
      view: async (_team, scope) => ({ scope, running: false, stoppable: false, messages: [] }),
      say: async () => undefined,
      stop: async () => false,
      close: async (_team, scope) => {
        closedChats.push(scope);
      },
    },
    inspector: {
      live: async () => Promise.reject(new Error('idle')),
      scopes: async () => [],
      changes: async () => [],
      diff: async () => '',
      repositoryFile: async () => undefined,
      links: async () => [],
      itemDocFiles: () => [],
      itemDocFile: () => undefined,
      mockBoards: () => [],
      mockFile: () => undefined,
    },
    preferences: {
      choiceOf: (team) => team.settings.defaultAgent,
      parallelItemsOf: (team) => team.settings.limits.parallelItems,
      profilesOf: async () => [],
      fallbackOf: async () => ({ model: null, effort: null }),
      forgetProfiles: () => undefined,
      change: () => undefined,
    },
    providerLogins: { start: async () => ({ state: 'none' }), stateOf: () => ({ state: 'none' }) },
    mcpServerLogins: { start: async () => ({ state: 'none' }), stateOf: () => ({ state: 'none' }), isLoggedIn: () => false },
    liveWork: runner,
    triggers,
    promptTuning,
    scoring: { requestSteps: async () => Promise.reject(new Error('no scoring')) },
    reviewGuides: {
      view: async () => Promise.reject(new Error('no guide')),
      status: async () => ({ state: 'none', outdated: false }),
      request: async () => Promise.reject(new Error('no guide')),
    },
    worktrees: {
      archived: async () => undefined,
      restore: async (_team, item) => item,
      remove: async (_team, item) => item,
      sync: async () => Promise.reject(new Error('no sync')),
    },
  };
  return createApi(deps);
}
