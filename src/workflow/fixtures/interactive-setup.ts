import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { vi } from 'vite-plus/test';
import { agentFor, sessionFor } from '../../agents/index.ts';
import { SESSION_AGENT_FLAGS_VARIABLE } from '../../agents/fixtures/session-agent.ts';
import { scriptedProfile } from '../../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../../agents/pi-worker/providers.ts';
import type { AgentSession } from '../../ports/session.ts';
import type { Team } from '../../domain/tenancy.ts';
import type { Store } from '../../ports/store.ts';
import { openStore } from '../../store/index.ts';
import { newTestItem } from '../../store/testing.ts';
import { checkGroup, stopGroup } from '../../shared/process-group.ts';
import { parseWorkflow } from '../loader.ts';
import { WorkflowRunner } from '../runner.ts';
import { directoryExecutor, settingsIn } from './runner-setup.ts';

const sessionAgent = fileURLToPath(new URL('../../agents/fixtures/session-agent.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, sessionAgent);

const WORKFLOW = `
name: discovery
title: Discovery
start: shaping
phases:
  - id: shaping
    kind: interactive
    title: Shaping
    lane: waiting
    prompt: shape.md
    actions:
      - { id: done, label: This is it, style: primary, to: specifying }
  - { id: specifying, kind: agent, title: Specifying, lane: working, prompt: specify.md, outcomes: { specified: done }, otherwise: stuck }
  - { id: stuck, kind: person, title: Stuck, lane: waiting }
  - { id: done, kind: done, title: Done, lane: done }
`;

export const stores: Store[] = [];
export const runners: WorkflowRunner[] = [];

export async function endHosts(store: Store): Promise<void> {
  for (const team of await store.tenancy.allTeams()) {
    for (const step of await store.steps.teamSteps(team.id)) {
      if (step.process !== null && (await checkGroup(step.process)) === 'ours') {
        await stopGroup(step.process.group, { graceMs: 2_000, killWaitMs: 2_000 });
      }
    }
  }
}

export interface AgentSetup {
  flags?: string[];
  sessionOf?: (runtime: string) => AgentSession | null;
}

export async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error('the wait timed out');
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export async function devyardInShaping({ flags = [], sessionOf = sessionFor }: AgentSetup = {}) {
  vi.stubEnv(SESSION_AGENT_FLAGS_VARIABLE, flags.join(' '));
  const profile = scriptedProfile('session-agent');
  const dir = mkdtempSync(join(tmpdir(), 'devyard-interactive-'));
  const settings = settingsIn(dir);
  writeFileSync(join(settings.promptRoot, 'shape.md'), 'shape {itemId} with the person');
  const team: Team = {
    id: 'team-acme-web',
    organizationId: 'org-acme',
    slug: 'web',
    name: 'Acme Web',
    settings: { ...settings, repositories: [], gate: [], agents: [profile], defaultAgent: { profile: profile.name, model: '', effort: '' } },
  };
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await store.tenancy.upsertOrganization({ id: team.organizationId, slug: 'acme', name: 'Acme' });
  await store.tenancy.upsertTeam(team);
  const item = await store.work.createItem({
    ...newTestItem('DEMO-1', { workflow: 'discovery', phase: 'shaping', branch: 'feat/demo' }),
    teamId: team.id,
  });
  const workflows = [parseWorkflow(WORKFLOW, 'discovery.yaml')];
  const newRunner = (): WorkflowRunner => {
    const runner = new WorkflowRunner({
      store,
      agentFor: (chosen, options) => agentFor(chosen, chosen.settings.defaultAgent, options),
      parallelItemsOf: () => 1,
      executorFor: () => directoryExecutor(join(dir, 'workspaces')),
      codeHostFor: () => {
        throw new Error('no code host in this test');
      },
      workflowsOf: () => workflows,
      runsDir: join(dir, 'runs'),
      pollMs: 50,
      now: () => new Date(),
      sessionOf,
    });
    runners.push(runner);
    return runner;
  };
  const worktree = join(dir, 'workspaces', 'DEMO-1');
  const turns = async (state?: string) =>
    (await store.steps.steps(item.id)).filter((step) => step.phase === 'shaping' && (state === undefined || step.state === state));
  const answers = async () => (await store.work.messages(item.id)).filter((message) => message.author === 'devyard').map((message) => message.body);
  const hostLog = (host = 1): string => {
    const file = join(dir, 'runs', 'acme', 'web', 'DEMO-1', 'conversation', 'sessions', String(host).padStart(3, '0'), 'agent.log');
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  };
  const release = (): void => writeFileSync(join(worktree, 'agent-go'), '');
  return { store, team, itemId: item.id, newRunner, worktree, turns, answers, hostLog, release };
}
