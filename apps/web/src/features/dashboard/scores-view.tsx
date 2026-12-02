import { Link } from '@tanstack/react-router';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PromptScoreRow, ScoreGroupRow, ScoresResponse } from '@devyard/server/api/score-contract.ts';
import { useScores, useTeamRef } from '../../api/queries.ts';
import { formatScore, scoreTone } from '../../components/score-badge.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { EmptyState, ErrorText } from '../../components/ui/field.tsx';
import { formatAge, formatDay } from '../../lib/format.ts';
import { useNow } from '../../lib/use-now.ts';
import { useTheme } from '../../lib/theme.ts';

const PALETTE = {
  light: ['#2a78d6', '#d6702a', '#2a9d6a', '#9a4fd0', '#c43d5a'],
  dark: ['#3987e5', '#e5873d', '#3cb37d', '#ad66e0', '#e05a75'],
};

const MAX_LINES = PALETTE.light.length;

type DayPoint = Record<string, string | number>;

function chartData(scores: ScoresResponse): { prompts: string[]; points: DayPoint[] } {
  const runsOfPrompt = new Map<string, number>();
  for (const row of scores.prompts) {
    runsOfPrompt.set(row.promptFile, (runsOfPrompt.get(row.promptFile) ?? 0) + row.runs);
  }
  const prompts = [...runsOfPrompt]
    .toSorted((first, second) => second[1] - first[1])
    .slice(0, MAX_LINES)
    .map(([prompt]) => prompt);
  const byDay = new Map<string, DayPoint>();
  for (const row of scores.days.filter((day) => prompts.includes(day.promptFile))) {
    byDay.set(row.day, { ...(byDay.get(row.day) ?? { day: row.day }), [row.promptFile]: Number(row.average.toFixed(2)) });
  }
  return { prompts, points: [...byDay.values()] };
}

function ScoreTrend({ scores }: { scores: ScoresResponse }) {
  const { theme } = useTheme();
  const { prompts, points } = chartData(scores);
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <h2 className="mb-3 font-semibold">Average score per day</h2>
      <div className="h-64 text-muted-foreground">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.12} />
            <XAxis
              dataKey="day"
              tickFormatter={formatDay}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'currentColor', fontSize: 11 }}
              minTickGap={28}
            />
            <YAxis domain={[0, 1]} tickLine={false} axisLine={false} tick={{ fill: 'currentColor', fontSize: 11 }} width={36} />
            <Tooltip
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }}
              labelFormatter={(label) => (typeof label === 'string' ? formatDay(label) : String(label))}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {prompts.map((prompt, index) => (
              <Line
                key={prompt}
                type="monotone"
                dataKey={prompt}
                stroke={PALETTE[theme][index]}
                strokeWidth={2}
                dot={{ r: 2.5 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function AverageCell({ row }: { row: ScoreGroupRow }) {
  return (
    <td className="px-2 py-2 text-right">
      <Badge tone={scoreTone(row.average)}>{formatScore(row.average)}</Badge>
    </td>
  );
}

function PromptTable({ rows, lowScore }: { rows: PromptScoreRow[]; lowScore: number }) {
  const team = useTeamRef();
  const now = useNow();
  return (
    <section className="rounded-xl border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-3 font-semibold">By prompt version</h2>
      <table className="w-full table-fixed text-[13px]">
        <thead>
          <tr className="text-left text-[11px] text-faint-foreground">
            <th className="px-4 py-2 font-medium">Prompt</th>
            <th className="w-16 px-2 py-2 text-right font-medium">Runs</th>
            <th className="w-20 px-2 py-2 text-right font-medium">Average</th>
            <th className="w-20 px-2 py-2 text-right font-medium">Low</th>
            <th className="w-28 px-4 py-2 text-right font-medium">Last run</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-border">
              <td className="px-4 py-2">
                <Link
                  to="/$org/$team/runs"
                  params={{ org: team.organization, team: team.team }}
                  search={{ prompt: row.promptFile }}
                  className="font-mono text-[12px] hover:underline"
                >
                  {row.promptFile}
                </Link>
                <span className="ml-2 font-mono text-[11px] text-muted-foreground">{row.promptHash.slice(0, 7) || 'no version'}</span>
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{row.runs}</td>
              <AverageCell row={row} />
              <td className="px-2 py-2 text-right tabular-nums">
                {row.low > 0 ? (
                  <Link
                    to="/$org/$team/runs"
                    params={{ org: team.organization, team: team.team }}
                    search={{ prompt: row.promptFile, maxScore: lowScore }}
                    className="text-danger hover:underline"
                  >
                    {row.low}
                  </Link>
                ) : (
                  '0'
                )}
              </td>
              <td className="px-4 py-2 text-right text-xs text-muted-foreground">{formatAge(row.lastAt, now)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function GroupTable({ title, rows }: { title: string; rows: ScoreGroupRow[] }) {
  return (
    <section className="rounded-xl border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-3 font-semibold">{title}</h2>
      <table className="w-full table-fixed text-[13px]">
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-border first:border-t-0">
              <td className="truncate px-4 py-2">{row.label}</td>
              <td className="w-16 px-2 py-2 text-right tabular-nums">{row.runs}</td>
              <AverageCell row={row} />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function ScoresView() {
  const scores = useScores();
  const data = scores.data;
  if (scores.error) return <ErrorText error={scores.error} />;
  if (!data) return <EmptyState title="Loading the scores" />;
  if (data.prompts.length === 0) {
    return (
      <EmptyState title="No scored run yet">
        Turn on `scoring` in team.yaml, and Devyard scores each finished agent run once its follow-up is known.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ScoreTrend scores={data} />
      <PromptTable rows={data.prompts} lowScore={data.lowScore} />
      <div className="grid gap-4 xl:grid-cols-2">
        <GroupTable title="By phase" rows={data.phases} />
        <GroupTable title="By model of the run" rows={data.models} />
      </div>
    </div>
  );
}
