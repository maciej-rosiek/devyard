import type { Team } from '../domain/tenancy.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { CodeHost } from '../ports/code-host.ts';
import type { Store } from '../ports/store.ts';

export interface TriggerDependencies {
  store: Store;
  env: Readonly<Record<string, string | undefined>>;
  codeHostFor(team: Team): CodeHost;
  workflowsOf(team: Team): Workflow[];
  isWorkingOn(itemId: string): boolean;
  publish(teamId: string): void;
  now(): Date;
}
