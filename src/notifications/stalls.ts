import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Step } from '../domain/steps.ts';
import type { Store } from '../ports/store.ts';

const AGENT_LOG = 'agent.log';
const MINUTE_MS = 60_000;

interface StallWatchDependencies {
  store: Store;
  now(): Date;
  publish(teamId: string): void;
}

interface Stall {
  step: Step;
  quietSince: number;
  quietMinutes: number;
}

export interface StallWatch {
  pass(): Promise<void>;
}

function lastOutputOf(step: Step): number {
  const started = Date.parse(step.startedAt);
  const log = step.dir === '' ? undefined : statSync(join(step.dir, AGENT_LOG), { throwIfNoEntry: false });
  return Math.max(started, log?.mtimeMs ?? started);
}

export function createStallWatch({ store, now, publish }: StallWatchDependencies): StallWatch {
  const noticedQuietSince = new Map<string, number>();

  async function stalledSteps(): Promise<Stall[]> {
    const stalled: Stall[] = [];
    for (const team of await store.tenancy.allTeams()) {
      const noticeMs = team.settings.limits.stallNoticeMinutes * MINUTE_MS;
      const running = noticeMs > 0 ? await store.steps.runningSteps(team.id) : [];
      for (const step of running.filter((candidate) => candidate.kind === 'agent')) {
        const quietSince = lastOutputOf(step);
        const quietMs = now().getTime() - quietSince;
        if (quietMs >= noticeMs) {
          stalled.push({ step, quietSince, quietMinutes: Math.floor(quietMs / MINUTE_MS) });
        }
      }
    }
    return stalled;
  }

  return {
    async pass() {
      const stalled = await stalledSteps();
      for (const { step, quietSince, quietMinutes } of stalled) {
        if (noticedQuietSince.get(step.id) !== quietSince) {
          noticedQuietSince.set(step.id, quietSince);
          await store.appendEvent(step.teamId, { type: 'step.stalled', itemId: step.itemId, stepId: step.id, quietMinutes });
          publish(step.teamId);
        }
      }
      const stillStalled = new Set(stalled.map(({ step }) => step.id));
      [...noticedQuietSince.keys()].filter((stepId) => !stillStalled.has(stepId)).forEach((stepId) => noticedQuietSince.delete(stepId));
    },
  };
}
