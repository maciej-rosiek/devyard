import { HOST_SANDBOX, NO_ENVIRONMENT } from '../domain/sandbox.ts';
import { REVIEW_GUIDE_OFF } from '../domain/review-guide.ts';
import { PROMPT_TUNING_OFF } from '../domain/prompt-tuning.ts';
import { SCORING_OFF } from '../domain/scores.ts';
import type { Step } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import { NO_TAKE_OVER } from '../domain/work.ts';
import type { Source } from '../domain/work.ts';
import type { NewItem, Store } from '../ports/store.ts';

export const TEST_TEAM: Team = {
  id: 'team-acme-web',
  organizationId: 'org-acme',
  slug: 'web',
  name: 'Acme Web',
  settings: {
    workflowDir: 'workflows',
    promptRoot: 'prompts',
    homeDir: '.',
    itemDocsDir: 'docs/items',
    itemDocsFolder: '{itemKey}',
    itemRecordLine: '',
    codeHost: 'github',
    branchTemplate: 'feat/{slug}',
    repositories: [{ name: 'acme-web', cloneUrl: 'https://example.invalid/acme-web.git', defaultBranch: 'main', copyFiles: [], copyFrom: '' }],
    gate: [{ name: 'acme-web', dir: 'repos/acme-web', command: 'pnpm verify' }],
    executor: { kind: 'directory', root: '/tmp/workspace' },
    agents: [],
    defaultAgent: { profile: 'claude', model: 'opus', effort: 'medium' },
    limits: {
      parallelItems: 2,
      agentTimeoutMinutes: 60,
      quietAfterResultMinutes: 5,
      removeWorktreeAfterDays: 7,
      stallNoticeMinutes: 10,
    },
    links: [],
    notifiers: [],
    sandbox: HOST_SANDBOX,
    environment: NO_ENVIRONMENT,
    scoring: SCORING_OFF,
    promptTuning: PROMPT_TUNING_OFF,
    reviewGuide: REVIEW_GUIDE_OFF,
  },
};

export const TEST_SOURCE: Source = {
  id: 'source-manual',
  teamId: TEST_TEAM.id,
  kind: 'manual',
  name: 'Manual',
  config: {},
  updates: {},
  writeBack: { title: true, description: false },
};

export async function seedTestTeam(store: Store): Promise<Team> {
  await store.tenancy.upsertOrganization({ id: TEST_TEAM.organizationId, slug: 'acme', name: 'Acme' });
  await store.tenancy.upsertTeam(TEST_TEAM);
  await store.intake.upsertSource(TEST_SOURCE);
  return TEST_TEAM;
}

export const NO_HIERARCHY = { issueKey: null, parentId: null, group: null, owner: null };

export function newTestItem(key: string, changes: Partial<NewItem> = {}): NewItem {
  return {
    key,
    teamId: TEST_TEAM.id,
    workflow: 'feature',
    phase: 'ready',
    title: key,
    description: '',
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
    ...changes,
  };
}

export function newTestStep(itemId: string, changes: Partial<Omit<Step, 'id'>> = {}): Omit<Step, 'id'> {
  return {
    itemId,
    teamId: TEST_TEAM.id,
    name: '01-specify',
    phase: 'specifying',
    kind: 'agent',
    round: 1,
    agent: 'claude',
    model: '',
    effort: '',
    state: 'running',
    outcome: '',
    failure: null,
    summary: [],
    reviewPoints: [],
    gate: [],
    questions: [],
    message: '',
    promptFile: '',
    promptHash: '',
    dir: '',
    startedAt: new Date().toISOString(),
    endedAt: null,
    lastOutputAt: null,
    process: null,
    sessionId: '',
    steeredBy: [],
    ...changes,
  };
}
