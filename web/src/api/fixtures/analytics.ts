import type { AnalyticsRange, AnalyticsResponse, UsageTotals } from '../../../../src/api/contract.ts';

const DAY = 24 * 60 * 60_000;
const DAYS_OF_RANGE: Record<AnalyticsRange, number> = { '1d': 1, '7d': 7, '30d': 30, '90d': 90 };
const HISTORY_DAYS = 180;

function seeded(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function emptyTotals(): UsageTotals {
  return {
    costUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    durationMs: 0,
    steps: 0,
    failedSteps: 0,
    unreportedSteps: 0,
  };
}

function add(left: UsageTotals, right: UsageTotals): UsageTotals {
  return {
    costUsd: left.costUsd + right.costUsd,
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    cacheReadTokens: left.cacheReadTokens + right.cacheReadTokens,
    cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
    durationMs: left.durationMs + right.durationMs,
    steps: left.steps + right.steps,
    failedSteps: left.failedSteps + right.failedSteps,
    unreportedSteps: left.unreportedSteps + right.unreportedSteps,
  };
}

function share(totals: UsageTotals, part: number): UsageTotals {
  return {
    costUsd: totals.costUsd * part,
    inputTokens: Math.round(totals.inputTokens * part),
    outputTokens: Math.round(totals.outputTokens * part),
    cacheReadTokens: Math.round(totals.cacheReadTokens * part),
    cacheWriteTokens: Math.round(totals.cacheWriteTokens * part),
    durationMs: Math.round(totals.durationMs * part),
    steps: Math.round(totals.steps * part),
    failedSteps: Math.round(totals.failedSteps * part),
    unreportedSteps: Math.round(totals.unreportedSteps * part),
  };
}

function dayTotals(daysAgo: number): UsageTotals & { day: string } {
  const date = new Date(Date.now() - daysAgo * DAY);
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  const growth = 1 + (HISTORY_DAYS - daysAgo) / HISTORY_DAYS;
  const steps = weekend ? Math.round(seeded(daysAgo) * 3) : Math.round((8 + seeded(daysAgo) * 14) * growth);
  const costUsd = steps * (1.6 + seeded(daysAgo + 400) * 1.4);
  return {
    day: date.toISOString().slice(0, 10),
    costUsd,
    inputTokens: Math.round(costUsd * 33_000),
    outputTokens: Math.round(costUsd * 13_500),
    cacheReadTokens: Math.round(costUsd * 1_450_000),
    cacheWriteTokens: Math.round(costUsd * 115_000),
    durationMs: Math.round(steps * (6 + seeded(daysAgo + 800) * 9) * 60_000),
    steps,
    failedSteps: steps > 0 && seeded(daysAgo + 1200) > 0.62 ? 1 + Math.round(seeded(daysAgo + 1600) * 2) : 0,
    unreportedSteps: seeded(daysAgo + 2000) > 0.9 ? 1 : 0,
  };
}

const MODELS = [
  { model: 'claude-opus-5-5', runtime: 'claude-code', part: 0.71 },
  { model: 'claude-sonnet-5-5', runtime: 'claude-code', part: 0.14 },
  { model: 'gpt-5.6-terra', runtime: 'openai', part: 0.12 },
  { model: 'claude-haiku-5-5', runtime: 'claude-code', part: 0.03 },
];

const WORKFLOW_PARTS = [
  { workflow: 'feature', part: 0.68 },
  { workflow: 'bugfix', part: 0.21 },
  { workflow: 'chore', part: 0.11 },
];

const TOP_ITEMS = [
  { key: 'ACME-174', title: 'Dark mode toggle for acme-web in standalone mode', costUsd: 12.79 },
  { key: 'ACME-170', title: 'Show the data freshness on each panel', costUsd: 5.04 },
  { key: 'ACME-177', title: 'Upgrade react-admin to 5.7', costUsd: 3.43 },
  { key: 'ACME-185', title: 'Move the report scheduler to the shared job runner', costUsd: 1.66 },
  { key: 'ACME-178', title: 'Saved personal views for dashboards', costUsd: 2.22 },
];

const RECENT_FAILURES: AnalyticsResponse['errors']['recent'] = [
  {
    itemKey: 'ACME-185',
    step: '02-build',
    failure: 'rate-limit',
    reason: 'The provider answered 429 twice within the retry window.',
    at: new Date(Date.now() - 5.6 * 3_600_000).toISOString(),
  },
  {
    itemKey: 'ACME-186',
    step: '01-diagnose',
    failure: 'timeout',
    reason: 'The agent wrote no output for 15 minutes.',
    at: new Date(Date.now() - 26 * 3_600_000).toISOString(),
  },
  {
    itemKey: 'ACME-177',
    step: '02-gate',
    failure: 'gate',
    reason: 'acme-admin: 2 type errors in ListFilters.tsx after the upgrade.',
    at: new Date(Date.now() - 31 * 3_600_000).toISOString(),
  },
  {
    itemKey: 'ACME-170',
    step: '02-build',
    failure: 'auth',
    reason: 'The Linear MCP server asked for a new login.',
    at: new Date(Date.now() - 60 * 3_600_000).toISOString(),
  },
  {
    itemKey: 'ACME-166',
    step: '01-fix',
    failure: 'agent',
    reason: 'The agent wrote no result.json.',
    at: new Date(Date.now() - 98 * 3_600_000).toISOString(),
  },
];

export function analyticsOf(range: AnalyticsRange): AnalyticsResponse {
  const length = DAYS_OF_RANGE[range];
  const days = Array.from({ length }, (_, index) => dayTotals(length - 1 - index));
  const previousDays = Array.from({ length }, (_, index) => dayTotals(2 * length - 1 - index));
  const totals = days.reduce<UsageTotals>(add, emptyTotals());
  const previousTotals = previousDays.reduce<UsageTotals>(add, emptyTotals());
  const failed = Math.max(totals.failedSteps, 1);
  return {
    range,
    totals,
    previousTotals,
    days,
    byModel: MODELS.map(({ model, runtime, part }) => ({ ...share(totals, part), model, runtime })),
    byWorkflow: WORKFLOW_PARTS.map(({ workflow, part }) => ({ ...share(totals, part), workflow })),
    topItems: TOP_ITEMS.map(({ key, title, costUsd }) => ({ ...share(totals, costUsd / Math.max(totals.costUsd, costUsd)), key, title })).sort(
      (left, right) => right.costUsd - left.costUsd,
    ),
    errors: {
      byClass: [
        { failure: 'rate-limit', count: Math.round(failed * 0.34) },
        { failure: 'timeout', count: Math.round(failed * 0.24) },
        { failure: 'gate', count: Math.round(failed * 0.2) },
        { failure: 'agent', count: Math.round(failed * 0.12) },
        { failure: 'auth', count: Math.round(failed * 0.1) },
      ],
      recent: RECENT_FAILURES,
    },
  };
}
