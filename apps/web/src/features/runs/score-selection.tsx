import { Gauge } from 'lucide-react';
import type { RunsScoreFilter } from '@devyard/server/api/score-contract.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';

export type ScoreSelection = { kind: 'runs'; stepOfRun: Map<string, string> } | { kind: 'filter' };

export const NO_SELECTION: ScoreSelection = { kind: 'runs', stepOfRun: new Map() };

export function selectionCount(selection: ScoreSelection, scorableInFilter: number): number {
  return selection.kind === 'filter' ? scorableInFilter : selection.stepOfRun.size;
}

interface ScoreSelectionBarProps {
  selection: ScoreSelection;
  scorableOnPage: number;
  scorableInFilter: number;
  filter: RunsScoreFilter;
  onSelectAllInFilter: () => void;
  onClear: () => void;
}

export function ScoreSelectionBar({ selection, scorableOnPage, scorableInFilter, filter, onSelectAllInFilter, onClear }: ScoreSelectionBarProps) {
  const scoreRuns = useTeamMutation('scoreRuns');
  const count = selectionCount(selection, scorableInFilter);
  const body = selection.kind === 'filter' ? { filter } : { stepIds: [...new Set(selection.stepOfRun.values())] };
  const pageIsSelected = selection.kind === 'runs' && selection.stepOfRun.size === scorableOnPage;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-5 py-2">
      <span className="text-xs text-muted-foreground">
        {selection.kind === 'filter' ? `All ${count} runs of this filter selected` : `${count} selected`}
      </span>
      {pageIsSelected && scorableInFilter > scorableOnPage ? (
        <Button size="sm" variant="ghost" onClick={onSelectAllInFilter}>
          Select all {scorableInFilter} in this filter
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="primary"
        disabled={scoreRuns.isPending || count === 0}
        title="Score the selected runs again or for the first time, several runs in one scorer run"
        onClick={() => scoreRuns.mutate({ body }, { onSuccess: onClear })}
      >
        <Gauge />
        Score {count}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear}>
        Clear
      </Button>
      <ErrorText error={scoreRuns.error} />
    </div>
  );
}
