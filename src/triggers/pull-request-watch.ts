import type { PullRequestFacts } from '../domain/pull-requests.ts';
import type { Trigger, TriggerState, WatchedItem } from '../domain/triggers.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { OpenPullRequestSnapshot, PullRequestActivity } from '../ports/code-host.ts';
import { errorMessage, RateLimitError } from '../shared/errors.ts';
import { phaseOf, workflowOf } from '../workflow/index.ts';
import type { TriggerDependencies } from './deps.ts';
import { linkedAtOf, newCursor, observe } from './pull-request-cursor.ts';
import { factsOf, factsOfSnapshot, recordFacts } from './pull-request-facts.ts';
import type { PullRequestEvent } from './pull-request-cursor.ts';
import { parsedConfig, pullRequestConfigSchema } from './schemas.ts';
import type { PullRequestConfig } from './schemas.ts';

const NOT_WATCHED: WatchedItem = { handledBefore: '', pullRequests: {} };
const BACKOFF_CAP_MINUTES = 60;
const MINUTE_MS = 60_000;

export type SaveTriggerState = (state: TriggerState) => Promise<void>;

interface Poll {
  deps: TriggerDependencies;
  team: Team;
  now: string;
  snapshots: OpenPullRequestSnapshot[];
  problems: string[];
  reads: number;
}

interface ItemObservation {
  events: PullRequestEvent[];
  watched: WatchedItem;
  facts: PullRequestFacts[];
}

function rethrowRateLimit(error: unknown): void {
  if (error instanceof RateLimitError) {
    throw error;
  }
}

async function openSnapshots(poll: Poll, items: Item[]): Promise<OpenPullRequestSnapshot[]> {
  const branches = [...new Set(items.map((item) => item.branch).filter((branch) => branch !== ''))];
  if (branches.length === 0) {
    return [];
  }
  const repositories = poll.team.settings.repositories.map((repository) => ({ name: repository.name, remoteUrl: repository.cloneUrl }));
  try {
    const snapshots = await poll.deps.codeHostFor(poll.team).openPullRequestsOfBranches(repositories, branches);
    poll.reads += 1;
    return snapshots;
  } catch (error) {
    rethrowRateLimit(error);
    poll.problems.push(`the open pull requests: ${errorMessage(error)}`);
    return [];
  }
}

function pullRequestUrlsOf(poll: Poll, item: Item, watched: WatchedItem): string[] {
  const takenOver = item.takeOver.pullRequests.map((pullRequest) => pullRequest.url);
  const stillOpen = Object.entries(watched.pullRequests).flatMap(([url, cursor]) => (cursor.reportedState === 'open' ? [url] : []));
  const ofBranch = item.branch === '' ? [] : poll.snapshots.filter((snapshot) => snapshot.branch === item.branch).map((snapshot) => snapshot.url);
  return [...new Set([...takenOver, ...stillOpen, ...ofBranch])];
}

async function activityOf(poll: Poll, url: string, knownUpdatedAt: string | undefined): Promise<PullRequestActivity> {
  const snapshot = poll.snapshots.find((candidate) => candidate.url === url);
  if (snapshot !== undefined && snapshot.updatedAt === knownUpdatedAt) {
    const { title, draft, headSha, failedChecks, reviewDecision, mergeable, updatedAt } = snapshot;
    return { url, title, draft, state: 'open', headSha, failedChecks, reviewDecision, mergeable, updatedAt, notes: [] };
  }
  const activity = await poll.deps.codeHostFor(poll.team).pullRequestActivity(url);
  poll.reads += 1;
  return activity;
}

async function observeItem(poll: Poll, item: Item, watched: WatchedItem): Promise<ItemObservation> {
  const pullRequests = { ...watched.pullRequests };
  const events: PullRequestEvent[] = [];
  const facts: PullRequestFacts[] = [];
  for (const url of pullRequestUrlsOf(poll, item, watched)) {
    try {
      const known = pullRequests[url];
      const activity = await activityOf(poll, url, known?.updatedAt);
      const observation = observe(activity, known ?? newCursor(linkedAtOf(item, url, poll.now), watched.handledBefore));
      events.push(...observation.events);
      facts.push(factsOf(activity, poll.now));
      pullRequests[url] = observation.cursor;
    } catch (error) {
      rethrowRateLimit(error);
      poll.problems.push(`${url}: ${errorMessage(error)}`);
    }
  }
  return { events, watched: { handledBefore: watched.handledBefore, pullRequests }, facts };
}

async function factsOnly(poll: Poll, item: Item): Promise<PullRequestFacts[]> {
  const ofBranch = item.branch === '' ? [] : poll.snapshots.filter((snapshot) => snapshot.branch === item.branch);
  const listed = new Set(ofBranch.map((snapshot) => snapshot.url));
  const facts = ofBranch.map((snapshot) => factsOfSnapshot(snapshot, poll.now));
  for (const known of item.pullRequestFacts.filter((candidate) => candidate.state === 'open' && !listed.has(candidate.url))) {
    try {
      facts.push(factsOf(await activityOf(poll, known.url, undefined), poll.now));
    } catch (error) {
      rethrowRateLimit(error);
      poll.problems.push(`${known.url}: ${errorMessage(error)}`);
    }
  }
  return facts;
}

function inWorkflow(trigger: Trigger, item: Item): boolean {
  return trigger.workflow === '' || item.workflow === trigger.workflow;
}

function inWatchedPhase(config: PullRequestConfig, item: Item): boolean {
  return config.from.length === 0 || config.from.includes(item.phase);
}

async function moveOnEvent(deps: TriggerDependencies, team: Team, config: PullRequestConfig, item: Item, events: PullRequestEvent[]): Promise<void> {
  const { store } = deps;
  const kinds = new Set(events.map((event) => event.kind));
  await store.work.postMessage({
    itemId: item.id,
    author: 'devyard',
    userId: null,
    body: events.map((event) => event.text).join('\n\n'),
  });
  if (config.to === '' || !config.from.includes(item.phase) || deps.isWorkingOn(item.id)) {
    return;
  }
  const workflow = workflowOf(deps.workflowsOf(team), item.workflow);
  if (phaseOf(workflow, item.phase).kind !== 'person') {
    return;
  }
  const target = phaseOf(workflow, config.to);
  const counters = Object.fromEntries(Object.entries(item.counters).filter(([name]) => !config.resetCounters.includes(name)));
  await store.work.changeItem(item.id, { counters }, null);
  await store.work.moveItem(item.id, target.id, [...kinds].join(', '));
}

function ofActiveItems(watched: Record<string, WatchedItem>, active: Item[]): Record<string, WatchedItem> {
  const ids = new Set(active.map((item) => item.id));
  return Object.fromEntries(Object.entries(watched).filter(([itemId]) => ids.has(itemId)));
}

function isDue(state: TriggerState, config: PullRequestConfig, now: string): boolean {
  if (state.nextPollAt !== null) {
    return Date.parse(now) >= Date.parse(state.nextPollAt);
  }
  return state.lastPolledAt === null || Date.parse(now) - Date.parse(state.lastPolledAt) >= config.pollMinutes * MINUTE_MS;
}

function finished(state: TriggerState, config: PullRequestConfig, poll: Poll, rateLimit: RateLimitError | undefined): TriggerState {
  const failed = rateLimit !== undefined || (poll.problems.length > 0 && poll.reads === 0);
  const failedPolls = failed ? state.failedPolls + 1 : 0;
  const waitMinutes = failed
    ? Math.min(config.pollMinutes * 2 ** (failedPolls - 1), Math.max(config.pollMinutes, BACKOFF_CAP_MINUTES))
    : config.pollMinutes;
  const backoffEnds = Date.parse(poll.now) + waitMinutes * MINUTE_MS;
  const resetAt = rateLimit?.resetAt ? Date.parse(rateLimit.resetAt) : Number.NEGATIVE_INFINITY;
  return {
    ...state,
    lastPolledAt: poll.now,
    nextPollAt: new Date(Math.max(backoffEnds, resetAt)).toISOString(),
    failedPolls,
    problem: poll.problems.join('; '),
  };
}

export async function observePullRequestFacts(deps: TriggerDependencies, team: Team): Promise<void> {
  const active = await deps.store.work.items(team.id, { archived: false });
  const items = active.filter((item) => item.branch !== '' || item.pullRequestFacts.some((facts) => facts.state === 'open'));
  if (items.length === 0) {
    return;
  }
  const poll: Poll = { deps, team, now: deps.now().toISOString(), snapshots: [], problems: [], reads: 0 };
  poll.snapshots = await openSnapshots(poll, items);
  for (const item of items) {
    await recordFacts(deps, team, item, await factsOnly(poll, item));
  }
  if (poll.problems.length > 0) {
    console.error(`problem: the pull requests of the team ${team.slug}: ${poll.problems.join('; ')}`);
  }
}

export async function watchPullRequests(deps: TriggerDependencies, team: Team, trigger: Trigger, save: SaveTriggerState): Promise<TriggerState> {
  const config = parsedConfig(pullRequestConfigSchema, trigger.config, trigger.name);
  const now = deps.now().toISOString();
  if (!isDue(trigger.state, config, now)) {
    return trigger.state;
  }
  const active = await deps.store.work.items(team.id, { archived: false });
  const items = active.filter((candidate) => inWorkflow(trigger, candidate));
  let state: TriggerState = { ...trigger.state, watched: ofActiveItems(trigger.state.watched, active) };
  const poll: Poll = { deps, team, now, snapshots: [], problems: [], reads: 0 };
  try {
    poll.snapshots = await openSnapshots(poll, items);
    for (const item of items) {
      try {
        if (!inWatchedPhase(config, item)) {
          await recordFacts(deps, team, item, await factsOnly(poll, item));
          continue;
        }
        const observation = await observeItem(poll, item, state.watched[item.id] ?? NOT_WATCHED);
        await recordFacts(deps, team, item, observation.facts);
        const fresh = observation.events.filter((event) => config.events.includes(event.kind));
        if (fresh.length > 0) {
          await moveOnEvent(deps, team, config, item, fresh);
        }
        state = { ...state, watched: { ...state.watched, [item.id]: observation.watched }, lastEventAt: fresh.length > 0 ? now : state.lastEventAt };
        await save(state);
        if (fresh.length > 0) {
          deps.publish(team.id);
        }
      } catch (error) {
        rethrowRateLimit(error);
        poll.problems.push(`${item.key}: ${errorMessage(error)}`);
      }
    }
  } catch (error) {
    if (!(error instanceof RateLimitError)) {
      throw error;
    }
    poll.problems.push(`the code host is rate limited: ${error.message}`);
    return finished(state, config, poll, error);
  }
  return finished(state, config, poll, undefined);
}
