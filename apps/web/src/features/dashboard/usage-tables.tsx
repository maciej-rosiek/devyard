import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { AnalyticsResponse, UsageTotals } from '@devyard/server/api/contract.ts';
import { useTeamRef } from '../../api/queries.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { formatCost, formatDateTime, formatDuration, formatTokens, totalTokens } from '../../lib/format.ts';
import { failureBadge } from '../../lib/failure-text.ts';

interface UsageRow {
  id: string;
  label: ReactNode;
  detail?: ReactNode;
  totals: UsageTotals;
}

function UsageTable({ title, rows, totalCost }: { title: string; rows: UsageRow[]; totalCost: number }) {
  return (
    <section className="rounded-xl border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-3 font-semibold">{title}</h2>
      <table className="w-full table-fixed text-[13px]">
        <thead>
          <tr className="text-left text-[11px] text-faint-foreground">
            <th className="px-4 py-2 font-medium" />
            <th className="w-16 px-2 py-2 text-right font-medium">Steps</th>
            <th className="w-20 px-2 py-2 text-right font-medium">Tokens</th>
            <th className="w-20 px-2 py-2 text-right font-medium">Time</th>
            <th className="w-24 px-4 py-2 text-right font-medium">Cost</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-border">
              <td className="px-4 py-2">
                <div className="truncate">{row.label}</div>
                {row.detail ? <div className="truncate text-[11px] text-muted-foreground">{row.detail}</div> : null}
                <div className="mt-1 h-1 rounded-full bg-muted">
                  <div className="h-1 rounded-full bg-accent" style={{ width: `${totalCost > 0 ? (row.totals.costUsd / totalCost) * 100 : 0}%` }} />
                </div>
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{row.totals.steps}</td>
              <td className="px-2 py-2 text-right tabular-nums">{formatTokens(totalTokens(row.totals))}</td>
              <td className="px-2 py-2 text-right tabular-nums">{formatDuration(row.totals.durationMs)}</td>
              <td className="px-4 py-2 text-right font-medium tabular-nums">{formatCost(row.totals.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function UsageTables({ analytics }: { analytics: AnalyticsResponse }) {
  const team = useTeamRef();
  const total = analytics.totals.costUsd;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <UsageTable
        title="By model"
        totalCost={total}
        rows={analytics.byModel.map((row) => ({ id: `${row.runtime}/${row.model}`, label: row.model, detail: row.runtime, totals: row }))}
      />
      <UsageTable
        title="By workflow"
        totalCost={total}
        rows={analytics.byWorkflow.map((row) => ({ id: row.workflow, label: row.workflow, totals: row }))}
      />
      <div className="xl:col-span-2">
        <UsageTable
          title="Top items"
          totalCost={total}
          rows={analytics.topItems.map((row) => ({
            id: row.key,
            label: (
              <Link to="/$org/$team/items/$key" params={{ org: team.organization, team: team.team, key: row.key }} className="hover:underline">
                <span className="mr-2 font-mono text-xs text-muted-foreground">{row.key}</span>
                {row.title}
              </Link>
            ),
            totals: row,
          }))}
        />
      </div>
    </div>
  );
}

export function ErrorsView({ analytics }: { analytics: AnalyticsResponse }) {
  const team = useTeamRef();
  const most = Math.max(1, ...analytics.errors.byClass.map((entry) => entry.count));
  return (
    <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
      <section className="rounded-xl border border-border bg-surface">
        <h2 className="border-b border-border px-4 py-3 font-semibold">Failures by class</h2>
        <ul className="flex flex-col gap-2.5 p-4">
          {analytics.errors.byClass.map((entry) => (
            <li key={entry.failure} className="grid grid-cols-[88px_1fr_28px] items-center gap-2">
              <span className="text-xs">{failureBadge(entry.failure)}</span>
              <div className="h-2 rounded-full bg-muted">
                <div className="h-2 rounded-full bg-danger/70" style={{ width: `${(entry.count / most) * 100}%` }} />
              </div>
              <span className="text-right text-xs tabular-nums">{entry.count}</span>
            </li>
          ))}
          {analytics.errors.byClass.length === 0 ? <li className="text-muted-foreground">No failure in this range.</li> : null}
        </ul>
      </section>
      <section className="rounded-xl border border-border bg-surface">
        <h2 className="flex items-center justify-between border-b border-border px-4 py-3 font-semibold">
          Recent failures
          <Link
            to="/$org/$team/runs"
            params={{ org: team.organization, team: team.team }}
            search={{ state: 'failed' }}
            className="text-xs font-normal text-accent hover:underline"
          >
            All failed runs
          </Link>
        </h2>
        <ul>
          {analytics.errors.recent.map((failure) => (
            <li
              key={`${failure.itemKey}/${failure.step}/${failure.at}`}
              className="flex items-start gap-3 border-b border-border px-4 py-2.5 last:border-b-0"
            >
              <span className="w-28 shrink-0 text-xs text-muted-foreground">{formatDateTime(failure.at)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Link
                    to="/$org/$team/items/$key"
                    params={{ org: team.organization, team: team.team, key: failure.itemKey }}
                    className="font-mono text-xs hover:underline"
                  >
                    {failure.itemKey}
                  </Link>
                  <span className="font-mono text-[11px] text-muted-foreground">{failure.step}</span>
                  <Badge tone="danger">{failureBadge(failure.failure)}</Badge>
                </div>
                <div className="mt-0.5 text-muted-foreground">{failure.reason}</div>
              </div>
            </li>
          ))}
          {analytics.errors.recent.length === 0 ? <li className="px-4 py-3 text-muted-foreground">No failure.</li> : null}
        </ul>
      </section>
    </div>
  );
}
