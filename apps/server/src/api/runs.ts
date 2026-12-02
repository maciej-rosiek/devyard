import type { RunState, RunView, RunsQuery, RunsResponse } from './contract.ts';

export const RUNS_PAGE = 50;

export const ALL_RUNS: RunsQuery = {
  state: 'all',
  kind: 'all',
  item: '',
  q: '',
  prompt: '',
  maxScore: null,
  unscored: false,
  cursor: '',
  limit: RUNS_PAGE,
};

export function cursorOf(run: Pick<RunView, 'startedAt' | 'id'>): string {
  return `${run.startedAt}|${run.id}`;
}

function newestFirst(first: RunView, second: RunView): number {
  return second.startedAt.localeCompare(first.startedAt) || second.id.localeCompare(first.id);
}

function matchesText(run: RunView, text: string): boolean {
  const wanted = text.trim().toLowerCase();
  if (wanted === '') {
    return true;
  }
  return [run.title, run.itemKey, run.stepName, run.phaseTitle, run.outcome, run.agent, run.model, run.promptFile].some((field) =>
    field.toLowerCase().includes(wanted),
  );
}

function stateCounts(runs: RunView[]): Record<RunState | 'all', number> {
  const counts: Record<RunState | 'all', number> = { all: runs.length, running: 0, finished: 0, failed: 0, blocked: 0, cancelled: 0 };
  for (const run of runs) {
    counts[run.state] += 1;
  }
  return counts;
}

export function selectRuns(runs: RunView[], query: RunsQuery): RunsResponse {
  const matching = runs
    .filter(
      (run) =>
        (query.kind === 'all' || run.kind === query.kind) &&
        (query.item === '' || run.itemKey === query.item) &&
        (query.prompt === '' || run.promptFile === query.prompt) &&
        (query.maxScore === null || (run.score !== null && run.score <= query.maxScore)) &&
        (!query.unscored || (run.kind !== 'score' && run.scorable && run.score === null)) &&
        matchesText(run, query.q),
    )
    .toSorted(newestFirst);
  const inState = query.state === 'all' ? matching : matching.filter((run) => run.state === query.state);
  const start = query.cursor === '' ? 0 : inState.findIndex((run) => cursorOf(run) === query.cursor) + 1;
  const page = inState.slice(start, start + query.limit);
  const last = page.at(-1);
  return {
    runs: page,
    next: last !== undefined && start + query.limit < inState.length ? cursorOf(last) : null,
    counts: stateCounts(matching),
    scorable: inState.filter((run) => run.kind !== 'score' && run.scorable).length,
  };
}
