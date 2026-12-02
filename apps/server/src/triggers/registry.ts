import type { Team } from '../domain/tenancy.ts';
import type { Trigger, TriggerKind, TriggerState } from '../domain/triggers.ts';
import type { TriggerDependencies } from './deps.ts';
import { watchPullRequests } from './pull-request-watch.ts';
import type { SaveTriggerState } from './pull-request-watch.ts';
import { runSchedule } from './schedule.ts';

export type PolledTrigger = (deps: TriggerDependencies, team: Team, trigger: Trigger, save: SaveTriggerState) => Promise<TriggerState>;

export const POLLED_TRIGGERS: Record<TriggerKind, PolledTrigger | null> = {
  schedule: (deps, team, trigger) => runSchedule(deps, team, trigger),
  'pull-request': watchPullRequests,
  webhook: null,
};
