import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import type { Step } from '../domain/steps.ts';
import type { Item } from '../domain/work.ts';
import type { Store } from '../ports/store.ts';
import { checkGroup } from '../shared/process-group.ts';

interface OrphanAgentsDependencies {
  store: Store;
  now(): Date;
  report(where: string, problem: string): void;
  ownedElsewhere(step: Step): Promise<boolean>;
}

export class OrphanAgents {
  private readonly deps: OrphanAgentsDependencies;
  private readonly waiting = new Map<string, Step>();
  private readonly adoptable = new Map<string, Step>();

  constructor(deps: OrphanAgentsDependencies) {
    this.deps = deps;
  }

  async settle(): Promise<void> {
    for (const team of await this.deps.store.tenancy.allTeams()) {
      for (const step of await this.deps.store.steps.runningSteps(team.id)) {
        if (!(await this.deps.ownedElsewhere(step))) {
          await this.settleStep(step);
        }
      }
    }
  }

  async blocks(item: Item): Promise<boolean> {
    const adopted = this.adoptable.get(item.id);
    if (adopted !== undefined && adopted.phase !== (item.pendingAction ?? item.phase)) {
      this.adoptable.delete(item.id);
      await this.fail(adopted);
    }
    const step = this.waiting.get(item.id);
    if (step === undefined) {
      return false;
    }
    await this.settleStep(step);
    return this.waiting.has(item.id);
  }

  async adopt(item: Item, phase: string): Promise<Step | undefined> {
    const step = this.adoptable.get(item.id);
    if (step === undefined || step.phase !== phase) {
      return undefined;
    }
    this.adoptable.delete(item.id);
    return step;
  }

  private async settleStep(step: Step): Promise<void> {
    const agent = step.process;
    const check = agent === null ? 'gone' : await checkGroup(agent);
    if (check === 'unknown') {
      this.wait(
        step,
        `Devyard cannot tell whether the agent of step ${step.name} (process group ${agent?.group ?? '?'}) still runs. It runs the item again once it is gone`,
      );
      return;
    }
    this.waiting.delete(step.itemId);
    const item = await this.deps.store.work.item(step.itemId);
    if (check === 'elsewhere' || item === undefined || item.archived !== null || step.phase !== (item.pendingAction ?? item.phase)) {
      if (check === 'elsewhere') {
        this.deps.report(step.itemId, `the agent of step ${step.name} ran on ${agent?.host ?? 'another host'}, so Devyard cannot pick it up`);
      }
      await this.fail(step);
      return;
    }
    this.adoptable.set(step.itemId, check === 'ours' ? step : { ...step, process: null });
  }

  private async fail(step: Step): Promise<void> {
    await this.deps.store.steps.finishStep(step.id, {
      state: 'failed',
      outcome: 'failed',
      failure: 'runtime',
      summary: [STOPPED_STEP_SUMMARY],
      endedAt: this.deps.now().toISOString(),
    });
  }

  private wait(step: Step, problem: string): void {
    if (!this.waiting.has(step.itemId)) {
      this.deps.report(step.itemId, problem);
    }
    this.waiting.set(step.itemId, step);
  }
}
