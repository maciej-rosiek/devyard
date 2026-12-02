import { vi } from 'vite-plus/test';
import { HOST_SANDBOX, NO_ENVIRONMENT } from '../../domain/sandbox.ts';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentFor, sessionFor } from '../../agents/index.ts';
import { NO_TAKE_OVER } from '../../domain/work.ts';
import type { NewItem } from '../../ports/store.ts';
import type { OpenPullRequest } from '../../domain/work.ts';
import { PROMPT_TUNING_OFF } from '../../domain/prompt-tuning.ts';
import { REVIEW_GUIDE_OFF } from '../../domain/review-guide.ts';
import { SCORING_OFF } from '../../domain/scores.ts';
import type { Team, TeamSettings } from '../../domain/tenancy.ts';
import type { CodeHost } from '../../ports/code-host.ts';
import type { Executor } from '../../ports/runtime.ts';
import type { Store } from '../../ports/store.ts';
import { openStore } from '../../store/index.ts';
import { loadWorkflows } from '../loader.ts';
import { WorkflowRunner } from '../runner.ts';
import type { RunnerDependencies } from '../runner.ts';
import { scriptedProfile } from '../../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../../agents/pi-worker/providers.ts';

const fakeAgent = fileURLToPath(new URL('./fake-agent.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fakeAgent);
const seedWorkflows = loadWorkflows(fileURLToPath(new URL('../../../../../example/teams/web/workflows', import.meta.url)));
export const stores: Store[] = [];

export function directoryExecutor(root: string): Executor {
  return {
    kind: 'directory',
    repositoryRoot: null,
    ensure: async ({ itemKey }) => {
      const dir = join(root, itemKey);
      mkdirSync(dir, { recursive: true });
      return dir;
    },
    release: async () => ({ removed: true }),
    fingerprint: async () => '',
  };
}

export function codeHostWith(pullRequests: OpenPullRequest[], closed: string[] = []): CodeHost {
  return {
    kind: 'github',
    repositoryOf: () => undefined,
    branchUrl: () => '',
    newestPullRequest: async () => undefined,
    openPullRequestsLinking: async () => pullRequests,
    closedPullRequests: async (urls) => urls.filter((url) => closed.includes(url)),
    openPullRequestsOfBranches: async () => [],
    pullRequestActivity: async (url) => ({
      url,
      title: '',
      draft: false,
      state: 'open',
      headSha: '',
      failedChecks: [],
      reviewDecision: '',
      mergeable: 'unknown',
      updatedAt: '',
      notes: [],
    }),
    openDraftPullRequest: async () => '',
  };
}

export function settingsIn(dir: string): TeamSettings {
  const promptRoot = join(dir, 'prompts');
  mkdirSync(promptRoot);
  for (const name of ['specify', 'build', 'review', 'publish', 'adopt']) {
    writeFileSync(join(promptRoot, `${name}.md`), `${name} {itemId} round {round}`);
  }
  return {
    workflowDir: '',
    promptRoot,
    homeDir: dir,
    itemDocsDir: 'docs/items',
    itemDocsFolder: '{itemKey}',
    itemRecordLine: '',
    codeHost: 'github',
    branchTemplate: 'feat/{slug}',
    repositories: [{ name: 'acme-web', cloneUrl: 'https://example.invalid/acme-web.git', defaultBranch: 'main', copyFiles: [], copyFrom: '' }],
    gate: [{ name: 'workspace', dir: '.', command: 'test -f built.txt' }],
    executor: { kind: 'directory', root: join(dir, 'workspaces') },
    agents: [scriptedProfile('fake-agent')],
    defaultAgent: { profile: 'fake', model: '', effort: '' },
    limits: {
      parallelItems: 2,
      agentTimeoutMinutes: 1,
      quietAfterResultMinutes: 5,
      removeWorktreeAfterDays: 7,
      stallNoticeMinutes: 0,
    },
    links: [],
    notifiers: [],
    sandbox: HOST_SANDBOX,
    environment: NO_ENVIRONMENT,
    scoring: SCORING_OFF,
    promptTuning: PROMPT_TUNING_OFF,
    reviewGuide: REVIEW_GUIDE_OFF,
  };
}

export async function devyardWithOneReadyItem(overrides: Partial<RunnerDependencies> = {}, itemChanges: Partial<NewItem> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-runner-'));
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  const team: Team = {
    id: 'team-acme-web',
    organizationId: 'org-acme',
    slug: 'web',
    name: 'Acme Web',
    settings: settingsIn(dir),
  };
  await store.tenancy.upsertOrganization({
    id: team.organizationId,
    slug: 'acme',
    name: 'Acme',
  });
  await store.tenancy.upsertTeam(team);
  await store.intake.upsertSource({
    id: 'source-tracker',
    teamId: team.id,
    kind: 'manual',
    name: 'Tracker',
    config: {},
    updates: {},
    writeBack: { title: true, description: false },
  });
  const item = await store.work.createItem({
    key: 'DEMO-1',
    teamId: team.id,
    workflow: 'delivery',
    phase: 'ready',
    title: 'Show the site in the report header',
    description: 'The header shows no site.',
    repositories: [],
    branch: '',
    worktreeDir: '',
    worktreeKeptBecause: '',
    source: null,
    groupKey: '',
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
    splitFrom: null,
    lastSeenMessageId: '',
    archived: null,
    createdBy: 'local',
    ...itemChanges,
  });
  const runner = new WorkflowRunner({
    store,
    sessionOf: sessionFor,
    agentFor: (team, options) => agentFor(team, team.settings.defaultAgent, options),
    parallelItemsOf: (team) => team.settings.limits.parallelItems,
    executorFor: () => directoryExecutor(join(dir, 'workspaces')),
    codeHostFor: () => codeHostWith([]),
    workflowsOf: () => seedWorkflows,
    runsDir: join(dir, 'runs'),
    pollMs: 1_000,
    now: () => new Date(),
    ...overrides,
  });
  return { store, runner, itemId: item.id, dir };
}
