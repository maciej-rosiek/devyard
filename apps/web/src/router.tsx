import { PULL_REQUEST_STATUSES } from '@devyard/server/domain/pull-requests.ts';
import type { PullRequestStatus } from '@devyard/server/domain/pull-requests.ts';
import { createRootRoute, createRoute, createRouter, lazyRouteComponent, Navigate, Outlet } from '@tanstack/react-router';
import { ANALYTICS_RANGES, RUN_KINDS, RUN_STATES } from '@devyard/server/api/contract.ts';
import type { AnalyticsRange, RunKind, RunState } from '@devyard/server/api/contract.ts';
import { TeamContext, useMe } from './api/queries.ts';
import { AppShell } from './components/layout/app-shell.tsx';
import { EmptyState } from './components/ui/field.tsx';
import { ArchivePage } from './features/archive/archive-page.tsx';
import { BoardPage } from './features/board/board-page.tsx';
import type { Grouping } from './features/board/columns.ts';
import { InboxPage } from './features/inbox/inbox-page.tsx';
import { ItemPage } from './features/item/item-page.tsx';
import { PromptsPage } from './features/prompts/prompts-page.tsx';
import { RunsPage } from './features/runs/runs-page.tsx';

function FirstTeam() {
  const me = useMe();
  const first = me.data?.teams[0];
  if (me.isPending) return null;
  if (!first) return <EmptyState title="No team">Ask an owner of your organization to add you to a team.</EmptyState>;
  return <Navigate to="/$org/$team/board" params={{ org: first.organization, team: first.team }} replace />;
}

const rootRoute = createRootRoute({ component: Outlet });

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: FirstTeam });

const teamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '$org/$team',
  component: function TeamLayout() {
    const { org, team } = teamRoute.useParams();
    return (
      <TeamContext value={{ organization: org, team }}>
        <AppShell />
      </TeamContext>
    );
  },
});

const teamIndexRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: '/',
  component: function TeamIndex() {
    const { org, team } = teamRoute.useParams();
    return <Navigate to="/$org/$team/board" params={{ org, team }} replace />;
  },
});

export interface BoardSearch {
  workflow?: string;
  group?: Grouping;
  pr?: PullRequestStatus;
}

function pullRequestStatusIn(value: unknown): PullRequestStatus | undefined {
  return PULL_REQUEST_STATUSES.find((status) => status === value);
}

const boardRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'board',
  validateSearch: (search: Record<string, unknown>): BoardSearch => ({
    ...(typeof search.workflow === 'string' ? { workflow: search.workflow } : {}),
    ...(search.group === 'phase' ? { group: 'phase' } : {}),
    ...(pullRequestStatusIn(search.pr) ? { pr: pullRequestStatusIn(search.pr) } : {}),
  }),
  component: BoardPage,
});

export interface ItemSearch {
  tab?: string;
  step?: string;
  file?: string;
}

const itemRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'items/$key',
  validateSearch: (search: Record<string, unknown>): ItemSearch => ({
    ...(typeof search.tab === 'string' ? { tab: search.tab } : {}),
    ...(typeof search.step === 'string' ? { step: search.step } : {}),
    ...(typeof search.file === 'string' && search.file !== '' ? { file: search.file } : {}),
  }),
  component: ItemPage,
});

export interface RunsSearch {
  state?: RunState;
  kind?: RunKind;
  q?: string;
  prompt?: string;
  maxScore?: number;
  unscored?: boolean;
  run?: string;
}

const runsRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'runs',
  validateSearch: (search: Record<string, unknown>): RunsSearch => {
    const state = RUN_STATES.find((candidate) => candidate === search.state);
    const kind = RUN_KINDS.find((candidate) => candidate === search.kind);
    return {
      ...(state ? { state } : {}),
      ...(kind ? { kind } : {}),
      ...(typeof search.q === 'string' && search.q !== '' ? { q: search.q } : {}),
      ...(typeof search.prompt === 'string' && search.prompt !== '' ? { prompt: search.prompt } : {}),
      ...(typeof search.maxScore === 'number' && search.maxScore >= 0 && search.maxScore <= 1 ? { maxScore: search.maxScore } : {}),
      ...(search.unscored === true ? { unscored: true } : {}),
      ...(typeof search.run === 'string' && search.run !== '' ? { run: search.run } : {}),
    };
  },
  component: RunsPage,
});

export interface PromptsSearch {
  prompt?: string;
}

const promptsRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'prompts',
  validateSearch: (search: Record<string, unknown>): PromptsSearch =>
    typeof search.prompt === 'string' && search.prompt !== '' ? { prompt: search.prompt } : {},
  component: PromptsPage,
});

export interface InboxSearch {
  entry?: string;
}

const inboxRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'inbox',
  validateSearch: (search: Record<string, unknown>): InboxSearch => (typeof search.entry === 'string' ? { entry: search.entry } : {}),
  component: InboxPage,
});

export interface DashboardSearch {
  range?: AnalyticsRange;
}

const dashboardRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'dashboard',
  validateSearch: (search: Record<string, unknown>): DashboardSearch => {
    const range = ANALYTICS_RANGES.find((candidate) => candidate === search.range);
    return range ? { range } : {};
  },
  component: lazyRouteComponent(() => import('./features/dashboard/dashboard-page.tsx'), 'DashboardPage'),
});

const archiveRoute = createRoute({ getParentRoute: () => teamRoute, path: 'archive', component: ArchivePage });

const routeTree = rootRoute.addChildren([
  indexRoute,
  teamRoute.addChildren([teamIndexRoute, boardRoute, itemRoute, inboxRoute, runsRoute, promptsRoute, dashboardRoute, archiveRoute]),
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
