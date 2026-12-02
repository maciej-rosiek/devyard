import type { AgentRunControl } from './step-runner.ts';
import { PERSON_STOP, STEER_STOP } from './steers.ts';

interface AgentRunEntry {
  controller: AbortController;
  steerLive: (() => Promise<boolean>) | null;
}

export class AgentRuns {
  private readonly runs = new Map<string, AgentRunEntry>();

  start(itemId: string, detach: AbortSignal): AgentRunControl {
    const entry: AgentRunEntry = { controller: new AbortController(), steerLive: null };
    this.runs.set(itemId, entry);
    return {
      signal: entry.controller.signal,
      detach,
      steerLive: (steer) => {
        entry.steerLive = steer;
      },
      done: () => {
        if (this.runs.get(itemId) === entry) {
          this.runs.delete(itemId);
        }
      },
    };
  }

  async steerNow(itemId: string): Promise<void> {
    const run = this.runs.get(itemId);
    if (run?.steerLive) {
      await run.steerLive();
    } else {
      run?.controller.abort(STEER_STOP);
    }
  }

  stop(itemId: string): boolean {
    const run = this.runs.get(itemId);
    run?.controller.abort(PERSON_STOP);
    return run !== undefined;
  }

  has(itemId: string): boolean {
    return this.runs.has(itemId);
  }
}
