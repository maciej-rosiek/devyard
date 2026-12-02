import { useNavigate, useSearch } from '@tanstack/react-router';
import { Activity, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { RUN_KINDS } from '@devyard/server/api/contract.ts';
import type { RunKind, RunState, RunView } from '@devyard/server/api/contract.ts';
import { RUNS_PAGE } from '@devyard/server/api/runs.ts';
import { useRuns } from '../../api/queries.ts';
import { RESIZE_FILL, useResizablePanel } from '../../components/layout/resizable.tsx';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState, ErrorText, TextInput } from '../../components/ui/field.tsx';
import { Select } from '../../components/ui/select.tsx';
import { cn } from '../../lib/cn.ts';
import { useNow } from '../../lib/use-now.ts';
import { RunPanel } from './run-panel.tsx';
import { RunRow } from './run-row.tsx';
import { NO_SELECTION, ScoreSelectionBar, selectionCount } from './score-selection.tsx';
import type { ScoreSelection } from './score-selection.tsx';

const STATE_CHIPS: { value: RunState | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'finished', label: 'Finished' },
  { value: 'failed', label: 'Failed' },
  { value: 'blocked', label: 'Waiting for a person' },
  { value: 'cancelled', label: 'Cancelled' },
];

const KIND_LABEL: Record<RunKind, string> = { agent: 'Agent steps', side: 'Side steps', gate: 'Gate runs', score: 'Scoring runs' };

const KIND_OPTIONS = [{ value: 'all', label: 'All kinds' }, ...RUN_KINDS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))];

export function RunsPage() {
  const search = useSearch({ from: '/$org/$team/runs' });
  const navigate = useNavigate({ from: '/$org/$team/runs' });
  const [text, setText] = useState(search.q ?? '');
  const [limit, setLimit] = useState(RUNS_PAGE);
  const state = search.state ?? 'all';
  const kind = search.kind ?? 'all';
  const prompt = search.prompt ?? '';
  const maxScore = search.maxScore ?? null;
  const unscored = search.unscored ?? false;
  const runs = useRuns({ state, kind, q: search.q ?? '', prompt, maxScore, unscored, limit });
  const [selection, setSelection] = useState<ScoreSelection>(NO_SELECTION);
  const now = useNow();
  const counts = runs.data?.counts;
  const panel = useResizablePanel({ id: 'run-panel', label: 'run panel', initial: 520, min: 360, max: 960, edge: 'left' });
  const list = runs.data?.runs ?? [];
  const selected = list.find((run) => run.id === search.run);
  const checkableOnPage = list.filter((run) => run.kind !== 'score' && run.scorable);
  const scorableInFilter = runs.data?.scorable ?? 0;
  const pageSelection = () => new Map(checkableOnPage.map((run) => [run.id, run.stepId]));
  const isChecked = (runId: string) => selection.kind === 'filter' || selection.stepOfRun.has(runId);
  const toggle = (run: RunView) => {
    const next = new Map(selection.kind === 'filter' ? pageSelection() : selection.stepOfRun);
    if (next.has(run.id)) {
      next.delete(run.id);
    } else {
      next.set(run.id, run.stepId);
    }
    setSelection({ kind: 'runs', stepOfRun: next });
  };
  const allOnPageChecked = checkableOnPage.length > 0 && checkableOnPage.every((run) => isChecked(run.id));
  const toggleAllOnPage = () => setSelection(allOnPageChecked ? NO_SELECTION : { kind: 'runs', stepOfRun: pageSelection() });

  const select = (runId: string | undefined) => void navigate({ search: (previous) => ({ ...previous, run: runId }), replace: true });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (event.key === 'Escape' && selected) {
        select(undefined);
        return;
      }
      if (event.key === ' ' && selected && selected.kind !== 'score' && selected.scorable) {
        event.preventDefault();
        toggle(selected);
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const index = list.findIndex((run) => run.id === selected?.id);
      const next = list[event.key === 'ArrowDown' ? index + 1 : Math.max(0, index - 1)];
      if (next) {
        event.preventDefault();
        select(next.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const changeSearch = (next: { state?: RunState | 'all'; kind?: string; q?: string; clearScore?: boolean; unscored?: boolean }) => {
    setLimit(RUNS_PAGE);
    setSelection(NO_SELECTION);
    void navigate({
      search: (previous) => {
        const wantedState = next.state ?? previous.state ?? 'all';
        const wantedKind = RUN_KINDS.find((candidate) => candidate === (next.kind ?? previous.kind));
        const wantedText = next.q ?? previous.q ?? '';
        return {
          ...(wantedState === 'all' ? {} : { state: wantedState }),
          ...(wantedKind ? { kind: wantedKind } : {}),
          ...(wantedText === '' ? {} : { q: wantedText }),
          ...(next.clearScore || previous.prompt === undefined ? {} : { prompt: previous.prompt }),
          ...(next.clearScore || previous.maxScore === undefined ? {} : { maxScore: previous.maxScore }),
          ...((next.unscored ?? previous.unscored) ? { unscored: true } : {}),
          ...(previous.run === undefined ? {} : { run: previous.run }),
        };
      },
      replace: true,
    });
  };

  return (
    <>
      <PageHeader title="Runs">
        <form
          className="relative"
          onSubmit={(event) => {
            event.preventDefault();
            changeSearch({ q: text.trim() });
          }}
        >
          <Search className="pointer-events-none absolute top-2 left-2 size-4 text-faint-foreground" />
          <TextInput
            aria-label="Search the runs"
            placeholder="Search item, step, outcome"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => changeSearch({ q: text.trim() })}
            className="w-64 pl-8"
          />
        </form>
        <Select value={kind} options={KIND_OPTIONS} onChange={(next) => changeSearch({ kind: next })} ariaLabel="Kind of run" />
      </PageHeader>
      <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-border px-5 py-2.5">
        {STATE_CHIPS.map((chip) => (
          <button
            key={chip.value}
            type="button"
            aria-pressed={chip.value === state}
            onClick={() => changeSearch({ state: chip.value })}
            className={cn(
              'flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground',
              chip.value === state && 'border-accent bg-accent-soft text-accent',
            )}
          >
            {chip.label}
            {counts ? <span className="tabular-nums opacity-70">{counts[chip.value]}</span> : null}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={unscored}
          onClick={() => changeSearch({ unscored: !unscored })}
          title="Only the runs that a scorer covers and that have no score yet"
          className={cn(
            'flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground',
            unscored && 'border-solid border-accent bg-accent-soft text-accent',
          )}
        >
          Not scored
        </button>
        {prompt !== '' || maxScore !== null ? (
          <button
            type="button"
            onClick={() => changeSearch({ clearScore: true })}
            className="flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-3 text-xs font-medium text-accent"
            title="Show every prompt and score"
          >
            {[prompt === '' ? '' : `prompt ${prompt}`, maxScore === null ? '' : `score at most ${maxScore}`].filter((part) => part !== '').join(', ')}
            <X className="size-3" />
          </button>
        ) : null}
      </div>
      {selectionCount(selection, scorableInFilter) > 0 ? (
        <ScoreSelectionBar
          selection={selection}
          scorableOnPage={checkableOnPage.length}
          scorableInFilter={scorableInFilter}
          filter={{ state, kind, q: search.q ?? '', prompt, maxScore, unscored }}
          onSelectAllInFilter={() => setSelection({ kind: 'filter' })}
          onClear={() => setSelection(NO_SELECTION)}
        />
      ) : null}
      <div className="flex min-h-0 flex-1">
        <div {...RESIZE_FILL} className="@container min-h-0 min-w-0 flex-1 overflow-y-auto">
          <ErrorText error={runs.error} />
          {checkableOnPage.length > 0 ? (
            <label className="flex cursor-pointer items-center gap-3 border-b border-border py-1.5 pl-[22px] text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={allOnPageChecked}
                onChange={toggleAllOnPage}
                aria-label="Select every run on this page that a scorer covers"
                className="size-3.5 cursor-pointer accent-[var(--color-accent)]"
              />
              Select the {checkableOnPage.length} runs on this page that a scorer covers
            </label>
          ) : null}
          {runs.data && runs.data.runs.length === 0 ? (
            <EmptyState icon={<Activity />} title="No run">
              {state === 'all' && kind === 'all' && (search.q ?? '') === '' && prompt === '' && maxScore === null && !unscored
                ? 'Devyard records a run for each step of an item.'
                : 'No run matches the filter.'}
            </EmptyState>
          ) : null}
          <ul>
            {list.map((run) => (
              <RunRow
                key={run.id}
                run={run}
                now={now}
                selected={run.id === selected?.id}
                checked={isChecked(run.id)}
                onSelect={() => select(run.id === selected?.id ? undefined : run.id)}
                onCheck={() => toggle(run)}
              />
            ))}
          </ul>
          {runs.data?.next ? (
            <div className="flex justify-center py-4">
              <Button size="sm" onClick={() => setLimit(limit + RUNS_PAGE)} disabled={runs.isFetching}>
                Show more
              </Button>
            </div>
          ) : null}
        </div>
        {selected ? (
          <>
            {panel.handle}
            <div style={{ width: panel.width }} className="flex min-h-0 shrink-0 flex-col border-l border-border bg-surface">
              <RunPanel key={selected.id} run={selected} now={now} onClose={() => select(undefined)} />
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
