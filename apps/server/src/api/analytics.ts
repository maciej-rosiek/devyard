import { dayOf } from '../domain/steps.ts';
import type { FailureClass, Step, Usage } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { Store, UsageBucket, UsageQuery } from '../ports/store.ts';
import type { AnalyticsRange, AnalyticsResponse, UsageTotals } from './contract.ts';
import { addTotals, NO_USAGE } from './summaries.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS: Record<AnalyticsRange, number> = { '1d': 1, '7d': 7, '30d': 30, '90d': 90 };
const TOP_ITEMS = 10;
const RECENT_ERRORS = 20;

export async function analyticsOf(store: Store, team: Team, range: AnalyticsRange, now: Date): Promise<AnalyticsResponse> {
  const days = RANGE_DAYS[range];
  const current = queryOf(team, now, days, 0);
  const previous = queryOf(team, now, days, days);
  const [buckets, previousBuckets, failed, items] = await Promise.all([
    store.steps.usageBuckets(current),
    store.steps.usageBuckets(previous),
    store.steps.failedSteps(current),
    allItems(store, team),
  ]);
  const usageOfItems = await Promise.all(items.map(async (item) => ({ item, usages: inRange(await store.steps.usageOfItem(item.id), current) })));
  const failedIds = new Set(failed.map((step) => step.id));
  const itemTotals = usageOfItems.map(({ item, usages }) => ({ item, totals: totalsOfUsage(usages, failedIds) }));
  const keyOf = new Map(items.map((item) => [item.id, item.key]));
  return {
    range,
    totals: sumBuckets(buckets),
    previousTotals: sumBuckets(previousBuckets),
    days: daysOf(current).map((day) => ({ day, ...sumBuckets(buckets.filter((bucket) => bucket.day === day)) })),
    byModel: groupBuckets(buckets),
    byWorkflow: byWorkflow(itemTotals),
    topItems: itemTotals
      .filter(({ totals }) => totals.steps > 0)
      .sort((left, right) => right.totals.costUsd - left.totals.costUsd)
      .slice(0, TOP_ITEMS)
      .map(({ item, totals }) => ({ key: item.key, title: item.title, ...totals })),
    errors: {
      byClass: errorClasses(failed),
      recent: failed.slice(0, RECENT_ERRORS).map((step) => ({
        itemKey: keyOf.get(step.itemId) ?? '',
        step: step.name,
        failure: step.failure ?? 'other',
        reason: step.message || step.summary.join(' ') || step.outcome,
        at: step.endedAt ?? step.startedAt,
      })),
    },
  };
}

function queryOf(team: Team, now: Date, days: number, daysBefore: number): UsageQuery {
  const to = new Date(now.getTime() - daysBefore * DAY_MS);
  const from = new Date(to.getTime() - (days - 1) * DAY_MS);
  return { teamId: team.id, from: from.toISOString(), to: to.toISOString() };
}

function daysOf({ from, to }: UsageQuery): string[] {
  const days: string[] = [];
  for (let at = new Date(from).getTime(); dayOf(new Date(at).toISOString()) <= dayOf(to); at += DAY_MS) {
    days.push(dayOf(new Date(at).toISOString()));
  }
  return days;
}

function inRange(usages: Usage[], { from, to }: UsageQuery): Usage[] {
  return usages.filter((usage) => dayOf(usage.createdAt) >= dayOf(from) && dayOf(usage.createdAt) <= dayOf(to));
}

async function allItems(store: Store, team: Team): Promise<Item[]> {
  const [active, archived] = await Promise.all([store.work.items(team.id, { archived: false }), store.work.items(team.id, { archived: true })]);
  return [...active, ...archived];
}

function bucketTotals(bucket: UsageBucket): UsageTotals {
  return {
    costUsd: bucket.costUsd,
    inputTokens: bucket.inputTokens,
    outputTokens: bucket.outputTokens,
    cacheReadTokens: bucket.cacheReadTokens,
    cacheWriteTokens: bucket.cacheWriteTokens,
    durationMs: bucket.durationMs,
    steps: bucket.steps,
    failedSteps: bucket.failedSteps,
    unreportedSteps: bucket.unreportedSteps,
  };
}

function sumBuckets(buckets: UsageBucket[]): UsageTotals {
  return buckets.map(bucketTotals).reduce(addTotals, NO_USAGE);
}

function groupBuckets(buckets: UsageBucket[]): AnalyticsResponse['byModel'] {
  const groups = groupBy(buckets, (bucket) => `${bucket.runtime}\u0000${bucket.model}`);
  return [...groups.values()]
    .flatMap((group) => {
      const [first] = group;
      return first ? [{ runtime: first.runtime, model: first.model, ...sumBuckets(group) }] : [];
    })
    .sort((left, right) => right.costUsd - left.costUsd);
}

function totalsOfUsage(usages: Usage[], failedIds: Set<string>): UsageTotals {
  const stepIds = new Set(usages.map((usage) => usage.stepId));
  const unreported = new Set(usages.filter((usage) => usage.inputTokens === null && usage.outputTokens === null).map((usage) => usage.stepId));
  const total = (valueOf: (usage: Usage) => number | null) => usages.reduce((sum, usage) => sum + (valueOf(usage) ?? 0), 0);
  return {
    costUsd: total((usage) => usage.costUsd),
    inputTokens: total((usage) => usage.inputTokens),
    outputTokens: total((usage) => usage.outputTokens),
    cacheReadTokens: total((usage) => usage.cacheReadTokens),
    cacheWriteTokens: total((usage) => usage.cacheWriteTokens),
    durationMs: total((usage) => usage.durationMs),
    steps: stepIds.size,
    failedSteps: [...stepIds].filter((id) => failedIds.has(id)).length,
    unreportedSteps: unreported.size,
  };
}

function byWorkflow(itemTotals: { item: Item; totals: UsageTotals }[]): AnalyticsResponse['byWorkflow'] {
  const groups = groupBy(itemTotals, ({ item }) => item.workflow);
  return [...groups.entries()]
    .map(([workflow, group]) => ({ workflow, ...group.map(({ totals }) => totals).reduce(addTotals, NO_USAGE) }))
    .filter((row) => row.steps > 0)
    .sort((left, right) => right.costUsd - left.costUsd);
}

function errorClasses(failed: Step[]): AnalyticsResponse['errors']['byClass'] {
  const counts = new Map<FailureClass, number>();
  for (const step of failed) {
    counts.set(step.failure ?? 'other', (counts.get(step.failure ?? 'other') ?? 0) + 1);
  }
  return [...counts.entries()].map(([failure, count]) => ({ failure, count })).sort((left, right) => right.count - left.count);
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  }
  return groups;
}
