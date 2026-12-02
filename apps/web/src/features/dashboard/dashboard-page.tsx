import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AnalyticsRange } from '@devyard/server/api/contract.ts';
import { useAnalytics, useTeamRef } from '../../api/queries.ts';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { EmptyState, ErrorText } from '../../components/ui/field.tsx';
import { Segmented, Tabs } from '../../components/ui/tabs.tsx';
import { cn } from '../../lib/cn.ts';
import { cacheTokens, formatChange, formatCost, formatDuration, formatTokens, totalTokens } from '../../lib/format.ts';
import { ScoresView } from './scores-view.tsx';
import { TrendChart } from './trend-chart.tsx';
import { ErrorsView, UsageTables } from './usage-tables.tsx';

const RANGES = [
  { value: '1d', label: '1d' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
] as const;

function StatCard({
  label,
  value,
  detail,
  current,
  previous,
  rangeLabel,
}: {
  label: string;
  value: string;
  detail: ReactNode;
  current: number;
  previous: number;
  rangeLabel: string;
}) {
  const change = formatChange(current, previous);
  const Icon = change.direction === 'up' ? ArrowUpRight : change.direction === 'down' ? ArrowDownRight : Minus;
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
      <div className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
        <span className={cn('inline-flex items-center gap-0.5 font-medium text-foreground', change.direction === 'flat' && 'text-muted-foreground')}>
          <Icon className="size-3.5" />
          {change.text}
        </span>
        vs the previous {rangeLabel}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const search = useSearch({ from: '/$org/$team/dashboard' });
  const navigate = useNavigate({ from: '/$org/$team/dashboard' });
  const team = useTeamRef();
  const range: AnalyticsRange = search.range ?? '30d';
  const analytics = useAnalytics(range);
  const [tab, setTab] = useState('overview');
  const data = analytics.data;

  return (
    <>
      <PageHeader title="Dashboard">
        <Segmented value={range} options={RANGES} onChange={(next) => void navigate({ search: { range: next } })} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-5">
          <ErrorText error={analytics.error} />
          {data ? (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <StatCard
                  label="Cost"
                  value={formatCost(data.totals.costUsd)}
                  detail={`${data.totals.unreportedSteps} steps without a reported cost`}
                  current={data.totals.costUsd}
                  previous={data.previousTotals.costUsd}
                  rangeLabel={range}
                />
                <StatCard
                  label="Tokens"
                  value={formatTokens(totalTokens(data.totals))}
                  detail={`${formatTokens(data.totals.inputTokens)} in · ${formatTokens(data.totals.outputTokens)} out · ${formatTokens(cacheTokens(data.totals))} cache`}
                  current={totalTokens(data.totals)}
                  previous={totalTokens(data.previousTotals)}
                  rangeLabel={range}
                />
                <StatCard
                  label="Run time"
                  value={formatDuration(data.totals.durationMs)}
                  detail="Agent and gate steps"
                  current={data.totals.durationMs}
                  previous={data.previousTotals.durationMs}
                  rangeLabel={range}
                />
                <StatCard
                  label="Steps"
                  value={String(data.totals.steps)}
                  detail={
                    <Link
                      to="/$org/$team/runs"
                      params={{ org: team.organization, team: team.team }}
                      search={{ state: 'failed' }}
                      className={cn('hover:underline', data.totals.failedSteps > 0 && 'text-danger')}
                    >
                      {data.totals.failedSteps} failed
                    </Link>
                  }
                  current={data.totals.steps}
                  previous={data.previousTotals.steps}
                  rangeLabel={range}
                />
              </div>
              <Tabs
                value={tab}
                onValueChange={setTab}
                tabs={[
                  {
                    value: 'overview',
                    label: 'Overview',
                    content: (
                      <div className="flex flex-col gap-4">
                        <TrendChart days={data.days} />
                        <UsageTables analytics={data} />
                      </div>
                    ),
                  },
                  { value: 'errors', label: `Errors (${data.totals.failedSteps})`, content: <ErrorsView analytics={data} /> },
                  { value: 'scores', label: 'Scores', content: <ScoresView /> },
                ]}
              />
            </>
          ) : null}
          {analytics.isPending ? <EmptyState title="Loading the numbers" /> : null}
        </div>
      </div>
    </>
  );
}
