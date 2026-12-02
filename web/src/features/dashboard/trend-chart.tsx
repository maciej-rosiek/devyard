import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnalyticsResponse, UsageTotals } from '../../../../src/api/contract.ts';
import { Segmented } from '../../components/ui/tabs.tsx';
import { formatCost, formatDay, formatDuration, formatTokens, totalTokens } from '../../lib/format.ts';
import { useTheme } from '../../lib/theme.ts';

const METRICS = [
  { value: 'cost', label: 'Cost' },
  { value: 'tokens', label: 'Tokens' },
  { value: 'time', label: 'Time' },
  { value: 'steps', label: 'Steps' },
] as const;

const MODES = [
  { value: 'daily', label: 'Daily' },
  { value: 'cumulative', label: 'Cumulative' },
] as const;

type Metric = (typeof METRICS)[number]['value'];
type Mode = (typeof MODES)[number]['value'];

const SERIES_COLOR = { light: '#2a78d6', dark: '#3987e5' };

const METRIC_OF: Record<Metric, { pick: (day: UsageTotals) => number; format: (value: number) => string }> = {
  cost: { pick: (day) => day.costUsd, format: formatCost },
  tokens: { pick: totalTokens, format: formatTokens },
  time: { pick: (day) => day.durationMs, format: formatDuration },
  steps: { pick: (day) => day.steps, format: (value) => String(Math.round(value)) },
};

interface Point {
  day: string;
  value: number;
}

function pointsOf(days: AnalyticsResponse['days'], metric: Metric, mode: Mode): Point[] {
  let total = 0;
  return days.map((day) => {
    const value = METRIC_OF[metric].pick(day);
    total += value;
    return { day: day.day, value: mode === 'cumulative' ? total : value };
  });
}

function ChartTooltip({
  active,
  payload,
  format,
}: {
  active?: boolean;
  payload?: readonly { payload?: Point }[];
  format: (value: number) => string;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs shadow-panel">
      <div className="text-muted-foreground">{formatDay(point.day)}</div>
      <div className="font-semibold tabular-nums">{format(point.value)}</div>
    </div>
  );
}

export function TrendChart({ days }: { days: AnalyticsResponse['days'] }) {
  const [metric, setMetric] = useState<Metric>('cost');
  const [mode, setMode] = useState<Mode>('daily');
  const { theme } = useTheme();
  const color = SERIES_COLOR[theme];
  const { format } = METRIC_OF[metric];
  const points = pointsOf(days, metric, mode);

  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Trend</h2>
        <div className="flex gap-2">
          <Segmented value={metric} options={METRICS} onChange={setMetric} />
          <Segmented value={mode} options={MODES} onChange={setMode} />
        </div>
      </div>
      <div className="h-64 text-muted-foreground">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.12} />
            <XAxis
              dataKey="day"
              tickFormatter={formatDay}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'currentColor', fontSize: 11 }}
              minTickGap={28}
            />
            <YAxis tickFormatter={format} tickLine={false} axisLine={false} tick={{ fill: 'currentColor', fontSize: 11 }} width={56} />
            <Tooltip
              content={(props) => <ChartTooltip active={props.active} payload={props.payload} format={format} />}
              cursor={{ stroke: 'currentColor', strokeOpacity: 0.3 }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={color}
              strokeWidth={2}
              fill="url(#trend-fill)"
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
