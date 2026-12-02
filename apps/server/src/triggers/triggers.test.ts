import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { itemPullRequestStatus } from '../domain/pull-requests.ts';
import type { Item } from '../domain/work.ts';
import type { CodeHost, OpenPullRequestSnapshot, PullRequestActivity, PullRequestNote } from '../ports/code-host.ts';
import type { Store } from '../ports/store.ts';
import { RateLimitError } from '../shared/errors.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { loadWorkflows } from '../workflow/loader.ts';
import type { TriggerDependencies } from './deps.ts';
import { readTriggersSeed } from './seed.ts';
import { createTriggerService } from './service.ts';

const exampleTeam = new URL('../../../../example/teams/web/', import.meta.url);
const workflows = loadWorkflows(fileURLToPath(new URL('workflows', exampleTeam)));

const stores: Store[] = [];

afterEach(async () => {
  for (const store of stores.splice(0)) {
    await store.close();
  }
});

async function seededStore(): Promise<Store> {
  const store = await openStore('sqlite::memory:');
  stores.push(store);
  await seedTestTeam(store);
  return store;
}

function activityOf(url: string, changes: Partial<PullRequestActivity> = {}): PullRequestActivity {
  return {
    url,
    title: '',
    draft: false,
    state: 'open',
    headSha: 'abc123',
    failedChecks: [],
    reviewDecision: '',
    mergeable: 'mergeable',
    updatedAt: '',
    notes: [],
    ...changes,
  };
}

function snapshotOf(url: string, branch: string, changes: Partial<OpenPullRequestSnapshot> = {}): OpenPullRequestSnapshot {
  return {
    url,
    title: '',
    draft: false,
    branch,
    headSha: 'abc123',
    failedChecks: [],
    reviewDecision: '',
    mergeable: 'mergeable',
    updatedAt: 'listed',
    ...changes,
  };
}

function codeHostWith(activity: Partial<PullRequestActivity>): CodeHost {
  return codeHostAnswering(async (url) => activityOf(url, activity));
}

function codeHostAnswering(activityOf: (url: string) => Promise<PullRequestActivity>): CodeHost {
  return {
    kind: 'fake',
    repositoryOf: () => undefined,
    branchUrl: () => '',
    newestPullRequest: async () => undefined,
    openPullRequestsLinking: async () => [],
    closedPullRequests: async () => [],
    openPullRequestsOfBranches: async (_, branches) =>
      branches.map((branch) => snapshotOf(`https://example.invalid/acme/acme-web/pull/7?head=${branch}`, branch)),
    pullRequestActivity: activityOf,
    openDraftPullRequest: async () => '',
  };
}

function minutesAfter(item: Item, minutes: number): string {
  return new Date(Date.parse(item.createdAt) + minutes * 60_000).toISOString();
}

function commentAt(id: string, at: string, kind: PullRequestNote['kind'] = 'comment'): PullRequestNote {
  return { id, kind, author: 'ada', body: `Note ${id}`, url: 'https://example.invalid/acme/acme-web/pull/7', at };
}

async function pollEveryTenMinutes(store: Store, codeHost: CodeHost, polls: number): Promise<void> {
  for (let poll = 0; poll < polls; poll += 1) {
    await createTriggerService(depsOf(store, { now: new Date(Date.UTC(2026, 10, 16, 10, poll * 10)) }, codeHost)).runDue();
  }
}

async function watchCodeReview(store: Store, config: Record<string, unknown>): Promise<void> {
  await store.triggers.upsertTrigger({
    id: `${TEST_TEAM.id}-reviews`,
    teamId: TEST_TEAM.id,
    kind: 'pull-request',
    name: 'Pull request feedback',
    workflow: '',
    enabled: true,
    config: { from: ['code-review'], ...config },
  });
}

function depsOf(store: Store, clock: { now: Date }, codeHost: CodeHost = codeHostWith({})): TriggerDependencies {
  return {
    store,
    env: {},
    codeHostFor: () => codeHost,
    workflowsOf: () => workflows,
    isWorkingOn: () => false,
    publish: () => undefined,
    now: () => clock.now,
  };
}

describe('triggers', () => {
  it('the example triggers.yaml seeds one trigger of each kind', () => {
    // given
    const file = fileURLToPath(new URL('triggers.yaml', exampleTeam));

    // when
    const triggers = readTriggersSeed(file, TEST_TEAM.id);

    // then
    expect(triggers.map((trigger) => trigger.kind).sort()).toEqual(['pull-request', 'schedule', 'webhook']);
  });

  it('a schedule creates one item at its due time, and not again in the same minute or after a restart', async () => {
    // given
    const store = await seededStore();
    await store.triggers.upsertTrigger({
      id: `${TEST_TEAM.id}-dependencies`,
      teamId: TEST_TEAM.id,
      kind: 'schedule',
      name: 'Dependency check',
      workflow: 'delivery',
      enabled: true,
      config: { cron: '0 9 * * 1-5', timeZone: 'UTC', title: 'Dependency check of {date}' },
    });
    const clock = { now: new Date('2026-11-16T08:58:00Z') };

    // when
    await createTriggerService(depsOf(store, clock)).runDue();
    clock.now = new Date('2026-11-16T09:00:30Z');
    await createTriggerService(depsOf(store, clock)).runDue();
    await createTriggerService(depsOf(store, clock)).runDue();
    clock.now = new Date('2026-11-16T09:05:00Z');
    await createTriggerService(depsOf(store, clock)).runDue();

    // then
    const items = await store.work.items(TEST_TEAM.id, { archived: false });
    expect(items.map((item) => [item.title, item.workflow, item.phase])).toEqual([['Dependency check of 2026-11-16', 'delivery', 'ready']]);
  });

  it('a team without a pull-request trigger still keeps the facts of the pull requests of its items', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(newTestItem('ACME-7', { phase: 'code-review', branch: 'feat/acme-7' }));
    const codeHost = codeHostWith({});

    // when
    await createTriggerService(depsOf(store, { now: new Date('2026-11-16T10:00:00Z') }, codeHost)).runDue();

    // then
    const observed = await store.work.item(item.id);
    expect(observed?.pullRequestFacts.map(({ url, state, draft }) => ({ url, state, draft }))).toEqual([
      { url: 'https://example.invalid/acme/acme-web/pull/7?head=feat/acme-7', state: 'open', draft: false },
    ]);
  });

  it('failed checks move an item from code review back to the build, with a message', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(
      newTestItem('ACME-174', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-174', counters: { buildRounds: 3 } }),
    );
    await store.triggers.upsertTrigger({
      id: `${TEST_TEAM.id}-reviews`,
      teamId: TEST_TEAM.id,
      kind: 'pull-request',
      name: 'Pull request feedback',
      workflow: '',
      enabled: true,
      config: { events: ['checks-failed', 'changes-requested'], from: ['code-review'], to: 'building', resetCounters: ['buildRounds'] },
    });
    const codeHost = codeHostWith({ failedChecks: ['unit tests', 'lint'] });
    const service = createTriggerService(depsOf(store, { now: new Date('2026-11-16T10:00:00Z') }, codeHost));

    // when
    await service.runDue();
    const afterEvent = await store.work.item(item.id);
    await store.work.moveItem(item.id, 'code-review', '');
    await createTriggerService(depsOf(store, { now: new Date('2026-11-16T10:10:00Z') }, codeHost)).runDue();

    // then
    const afterRepeat = await store.work.item(item.id);
    const messages = await store.work.messages(item.id);
    expect(afterEvent?.phase).toBe('building');
    expect(afterEvent?.counters).toEqual({});
    expect(afterRepeat?.phase).toBe('code-review');
    expect(messages.map((message) => [message.author, message.body])).toEqual([
      ['devyard', 'Checks failed on https://example.invalid/acme/acme-web/pull/7?head=feat/acme-174: unit tests, lint.'],
    ]);
  });

  it('a pull request that cannot be read leaves the other items alone, and the trigger names it as its problem', async () => {
    // given
    const store = await seededStore();
    const healthy = await store.work.createItem(newTestItem('ACME-1', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-1' }));
    await store.work.createItem(newTestItem('ACME-2', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-2' }));
    await watchCodeReview(store, { events: ['checks-failed'] });
    const codeHost = codeHostAnswering(async (url) => {
      if (url.endsWith('feat/acme-2')) {
        throw new Error('gh: HTTP 404');
      }
      return activityOf(url, { failedChecks: ['lint'] });
    });

    // when
    await pollEveryTenMinutes(store, codeHost, 3);

    // then
    const messages = await store.work.messages(healthy.id);
    const trigger = await store.triggers.trigger(`${TEST_TEAM.id}-reviews`);
    expect(messages).toHaveLength(1);
    expect(trigger?.state.problem).toBe('https://example.invalid/acme/acme-web/pull/7?head=feat/acme-2: gh: HTTP 404');
  });

  it('a pull request with more than 300 notes posts them once', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(newTestItem('ACME-3', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-3' }));
    await watchCodeReview(store, { events: ['review-comment'] });
    const notes = Array.from({ length: 302 }, (_, index) => commentAt(`c${index}`, minutesAfter(item, 1 + (index % 5))));
    const codeHost = codeHostWith({ notes });

    // when
    await pollEveryTenMinutes(store, codeHost, 3);

    // then
    const messages = await store.work.messages(item.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.body.split('commented on')).toHaveLength(303);
  });

  it('changes requested while the item was building move it back from code review', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(newTestItem('ACME-4', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-4' }));
    await watchCodeReview(store, { events: ['changes-requested'], to: 'building' });
    const review = commentAt('r1', minutesAfter(item, 30), 'changes-requested');
    const codeHost = codeHostWith({ notes: [review] });

    // when
    await pollEveryTenMinutes(store, codeHost, 1);

    // then
    const moved = await store.work.item(item.id);
    const messages = await store.work.messages(item.id);
    expect(moved?.phase).toBe('building');
    expect(messages.map((message) => message.body)).toEqual(['ada requested changes on https://example.invalid/acme/acme-web/pull/7:\n\n> Note r1']);
  });

  it('a taken-over pull request ignores the notes from before the take-over', async () => {
    // given
    const store = await seededStore();
    const url = 'https://example.invalid/acme/acme-web/pull/9';
    const takenAt = '2026-11-16T09:00:00.000Z';
    const pullRequest = {
      repository: 'acme-web',
      number: 9,
      url,
      title: 'Old work',
      branch: 'old',
      baseBranch: 'main',
      updatedAt: takenAt,
      linkedIssue: 'ACME-5',
    };
    const item = await store.work.createItem(
      newTestItem('ACME-5', {
        workflow: 'delivery',
        phase: 'code-review',
        takeOver: { checked: true, checkedAt: takenAt, rootRepository: '', pullRequests: [pullRequest], sharesSourceOf: null },
      }),
    );
    await watchCodeReview(store, { events: ['review-comment'] });
    const notes = [commentAt('old', '2026-11-15T09:00:00Z'), commentAt('new', '2026-11-16T09:30:00Z')];
    const codeHost = codeHostAnswering(async (asked) => activityOf(asked, { notes }));

    // when
    await pollEveryTenMinutes(store, codeHost, 2);

    // then
    const messages = await store.work.messages(item.id);
    expect(messages.map((message) => message.body)).toEqual(['ada commented on https://example.invalid/acme/acme-web/pull/7:\n\n> Note new']);
  });

  it('a rate-limited code host is not asked again before its reset', async () => {
    // given
    const store = await seededStore();
    await store.work.createItem(newTestItem('ACME-6', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-6' }));
    await watchCodeReview(store, { events: ['checks-failed'] });
    const asked: string[] = [];
    const codeHost: CodeHost = {
      ...codeHostWith({}),
      openPullRequestsOfBranches: async () => {
        asked.push('list');
        throw new RateLimitError('API rate limit exceeded', '2026-11-16T10:35:00.000Z');
      },
    };

    // when
    await pollEveryTenMinutes(store, codeHost, 5);

    // then
    const trigger = await store.triggers.trigger(`${TEST_TEAM.id}-reviews`);
    expect(asked).toHaveLength(2);
    expect(trigger?.state.nextPollAt).toBe('2026-11-16T10:50:00.000Z');
    expect(trigger?.state.problem).toBe('the code host is rate limited: API rate limit exceeded');
  });

  it('reads the notes of a pull request again only when it changed, and its checks on every poll', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(newTestItem('ACME-7', { workflow: 'delivery', phase: 'code-review', branch: 'feat/acme-7' }));
    await watchCodeReview(store, { events: ['checks-failed', 'review-comment'] });
    const url = 'https://example.invalid/acme/acme-web/pull/7';
    const listing = snapshotOf(url, 'feat/acme-7', { updatedAt: '2026-11-16T09:00:00Z' });
    const viewed: string[] = [];
    const codeHost: CodeHost = {
      ...codeHostWith({}),
      openPullRequestsOfBranches: async () => [listing],
      pullRequestActivity: async (asked) => {
        viewed.push(asked);
        return activityOf(asked, { updatedAt: listing.updatedAt, notes: [commentAt('c1', minutesAfter(item, 1))] });
      },
    };

    // when
    await pollEveryTenMinutes(store, codeHost, 2);
    listing.failedChecks = ['lint'];
    await createTriggerService(depsOf(store, { now: new Date('2026-11-16T10:30:00Z') }, codeHost)).runDue();

    // then
    const messages = await store.work.messages(item.id);
    expect(viewed).toEqual([url]);
    expect(messages.map((message) => message.body)).toEqual([`ada commented on ${url}:\n\n> Note c1`, `Checks failed on ${url}: lint.`]);
  });

  it('keeps the facts of the pull requests of an item in any phase and works out its status on read', async () => {
    // given
    const store = await seededStore();
    const item = await store.work.createItem(newTestItem('ACME-8', { workflow: 'delivery', phase: 'building', branch: 'feat/acme-8' }));
    await watchCodeReview(store, { events: ['checks-failed'] });
    const url = 'https://example.invalid/acme/acme-web/pull/8';
    let listing = snapshotOf(url, 'feat/acme-8', { failedChecks: ['lint'], reviewDecision: 'review-required' });
    const codeHost: CodeHost = { ...codeHostWith({}), openPullRequestsOfBranches: async () => [listing] };

    // when
    await pollEveryTenMinutes(store, codeHost, 1);
    const failing = await store.work.item(item.id);
    listing = { ...listing, failedChecks: [], reviewDecision: 'approved', updatedAt: 'later' };
    await createTriggerService(depsOf(store, { now: new Date('2026-11-16T10:30:00Z') }, codeHost)).runDue();

    // then
    const approved = await store.work.item(item.id);
    expect(failing ? itemPullRequestStatus(failing.pullRequestFacts) : null).toBe('checks-failed');
    expect(approved ? itemPullRequestStatus(approved.pullRequestFacts) : null).toBe('approved');
    expect(approved?.phase).toBe('building');
    expect(await store.work.messages(item.id)).toEqual([]);
  });
});
