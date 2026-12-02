import { hostname } from 'node:os';
import type { Step } from '../domain/steps.ts';
import type { Store } from '../ports/store.ts';
import { checkGroup, stopGroup } from '../shared/process-group.ts';

const STOP_TIMES = { graceMs: 5_000, killWaitMs: 1_000 };

export async function runningAgentsOnThisHost(store: Store): Promise<Step[]> {
  const steps: Step[] = [];
  for (const team of await store.tenancy.allTeams()) {
    const running = await store.steps.runningSteps(team.id);
    steps.push(...running.filter((step) => step.kind === 'agent' && step.process !== null && step.process.host === hostname()));
  }
  return steps;
}

export async function stopAgentGroups(steps: Step[]): Promise<void> {
  await Promise.all(
    steps.map(async ({ process: agent }) => {
      if (agent !== null && (await checkGroup(agent)) === 'ours') {
        await stopGroup(agent.group, STOP_TIMES);
      }
    }),
  );
}
