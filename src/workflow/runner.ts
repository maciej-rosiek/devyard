import { TransientAgentFailure } from '../domain/steps.ts';
import type { Step } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { ActionRequest, Item, Message, SplitChild, SteerMode } from '../domain/work.ts';
import { RUN_FAILED_STEP_AGAIN } from '../domain/workflow.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { CodeHost } from '../ports/code-host.ts';
import type { ChosenAgent, Executor } from '../ports/runtime.ts';
import type { OpenedSandbox, SandboxOpening } from '../ports/sandbox.ts';
import type { AgentSession } from '../ports/session.ts';
import type { Store } from '../ports/store.ts';
import { AgentRuns } from './agent-runs.ts';
import { stopAgentGroups, runningAgentsOnThisHost } from './detached-agents.ts';
import { decideOnMessage, handoverPhase, isAutomatic, phaseOf, workflowOf } from './engine.ts';
import { InteractivePhases } from './interactive-phases.ts';
import { ItemAdvance } from './item-advance.ts';
import { PLAIN_SANDBOX } from './plain-sandbox.ts';
import { ItemBackoff } from './item-backoff.ts';
import { ItemShaping } from './item-shaping.ts';
import { PersonInput } from './person-input.ts';
import { OrphanAgents } from './orphan-agents.ts';
import { lastPersonMessageIsNew } from './step-runner.ts';
import { handoverMessage } from './thread-messages.ts';
import { errorMessage } from '../shared/errors.ts';

export interface RunnerDependencies {
  store: Store;
  agentFor(team: Team, options: { fast: boolean }): ChosenAgent;
  parallelItemsOf(team: Team): number;
  executorFor(team: Team): Executor;
  codeHostFor(team: Team): CodeHost;
  workflowsOf(team: Team): Workflow[];
  runsDir: string;
  pollMs: number;
  now(): Date;
  onProblem?(where: string, error: unknown): void;
  firstRetryMs?: number;
  attachToMessage?(team: Team, item: Item, messageId: string, attachmentIds: string[]): Promise<void>;
  sandboxFor?(team: Team, request: SandboxOpening): Promise<OpenedSandbox>;
  sessionOf(runtime: string): AgentSession | null;
}

interface Work {
  team: Team;
  retried: boolean;
  run(): Promise<void>;
}

const FIRST_RETRY_MS = 30_000;
const FIRST_TRANSIENT_RETRY_MS = 60_000;
const LONGEST_TRANSIENT_RETRY_MS = 15 * 60_000;
const LONGEST_RETRY_MS = 10 * 60_000;
const FAILURES_BEFORE_HANDOVER = 3;
const REDIRECT_ACTION = 'redirect';

export class WorkflowRunner {
  private readonly deps: RunnerDependencies;
  private readonly working = new Map<string, string>();
  private readonly personInput: PersonInput;
  private readonly shaping: ItemShaping;
  private readonly inFlight = new Set<Promise<void>>();
  private readonly backoff: ItemBackoff;
  private readonly transientBackoff: ItemBackoff;
  private readonly itemAdvance: ItemAdvance;
  private readonly orphans: OrphanAgents;
  readonly interactive: InteractivePhases;
  private detachRuns = new AbortController();
  private readonly agentRuns = new AgentRuns();
  private loop: Promise<void> | null = null;
  private stopping = false;
  private wokenDuringPass = false;
  private wakeSleeper: () => void = () => {};

  constructor(deps: RunnerDependencies) {
    this.deps = deps;
    this.backoff = new ItemBackoff({ firstMs: deps.firstRetryMs ?? FIRST_RETRY_MS, longestMs: LONGEST_RETRY_MS });
    this.transientBackoff = new ItemBackoff({ firstMs: deps.firstRetryMs ?? FIRST_TRANSIENT_RETRY_MS, longestMs: LONGEST_TRANSIENT_RETRY_MS });
    this.personInput = new PersonInput({
      store: deps.store,
      teamOf: (teamId) => this.teamOf(teamId),
      workflowOf: (team, name) => this.workflowOf(team, name),
      isWorking: (itemId) => this.working.has(itemId),
      attachToMessage: deps.attachToMessage ?? (async () => undefined),
      wake: () => this.wake(),
    });
    this.shaping = new ItemShaping({
      store: deps.store,
      teamOf: (teamId) => this.teamOf(teamId),
      workflowOf: (team, name) => this.workflowOf(team, name),
      isWorking: (itemId) => this.working.has(itemId),
      wake: () => this.wake(),
    });
    this.orphans = new OrphanAgents({
      store: deps.store,
      now: deps.now,
      report: (where, problem) => this.report(where, new Error(problem)),
      ownedElsewhere: (step) => this.interactive.ownsStep(step),
    });
    this.itemAdvance = new ItemAdvance({
      store: deps.store,
      agentFor: deps.agentFor,
      executorFor: deps.executorFor,
      codeHostFor: deps.codeHostFor,
      runsDir: deps.runsDir,
      now: deps.now,
      startAgentRun: (itemId) => this.agentRuns.start(itemId, this.detachRuns.signal),
      adoptedStep: (item, phase) => this.orphans.adopt(item, phase),
      sandboxFor: deps.sandboxFor ?? (async () => PLAIN_SANDBOX),
      isStopping: () => this.stopping,
    });
    this.interactive = new InteractivePhases({
      store: deps.store,
      teamOf: (teamId) => this.teamOf(teamId),
      workflowOf: (team, name) => this.workflowOf(team, name),
      advance: this.itemAdvance,
      sessionOf: deps.sessionOf,
      attachToMessage: deps.attachToMessage ?? (async () => undefined),
      detach: () => this.detachRuns.signal,
      report: (where, error) => this.report(where, error),
    });
  }

  async act(itemId: string, actionId: string, request: ActionRequest, userId: string): Promise<Item> {
    await this.interactive.leaveFor(itemId, actionId, request);
    if (actionId === REDIRECT_ACTION) {
      return this.personInput.redirect(itemId, request.text ?? '', userId, request.attachments ?? []);
    }
    if (actionId === RUN_FAILED_STEP_AGAIN) {
      return this.personInput.runFailedStepAgain(itemId);
    }
    return this.personInput.act(itemId, actionId, request, userId);
  }

  split(itemId: string, comment: string, userId: string): Promise<Item> {
    return this.shaping.split(itemId, comment, userId);
  }

  approveSplit(itemId: string, children: SplitChild[], userId: string): Promise<Item> {
    return this.shaping.approveSplit(itemId, children, userId);
  }

  discardSplit(itemId: string): Promise<Item> {
    return this.shaping.discardSplit(itemId);
  }

  merge(itemIds: string[], intoId: string, comment: string, userId: string): Promise<Item> {
    return this.shaping.merge(itemIds, intoId, comment, userId);
  }

  say(itemId: string, text: string, userId: string, attachmentIds: string[] = []): Promise<Message> {
    return this.personInput.say(itemId, text, userId, attachmentIds);
  }

  async steer(itemId: string, text: string, userId: string, mode: SteerMode, attachmentIds: string[] = []): Promise<Message> {
    const message = await this.personInput.steer(itemId, text, userId, mode, attachmentIds);
    if (mode === 'now') {
      await this.agentRuns.steerNow(itemId);
    }
    return message;
  }

  cancelSteer(itemId: string, messageId: string): Promise<void> {
    return this.personInput.cancelSteer(itemId, messageId);
  }

  stopStep(itemId: string): boolean {
    return this.agentRuns.stop(itemId);
  }

  runningAgentsOnThisHost(): Promise<Step[]> {
    return runningAgentsOnThisHost(this.deps.store);
  }

  async stopRunningAgents(steps: Step[]): Promise<void> {
    await stopAgentGroups(steps);
    for (const step of steps) {
      const item = await this.deps.store.work.item(step.itemId);
      if (item !== undefined) {
        const team = await this.teamOf(item.teamId);
        await this.itemAdvance.recordStop(this.workflowOf(team, item.workflow), item, step);
      }
    }
  }

  isRunningAgent(itemId: string): boolean {
    return this.agentRuns.has(itemId);
  }

  async tick(): Promise<string[]> {
    const problems: string[] = [];
    for (const item of await this.deps.store.work.activeItemsOfAllTeams()) {
      try {
        const work = this.working.has(item.id) ? null : await this.pickUp(item);
        if (work) {
          this.working.set(item.id, item.teamId);
          await work.run().finally(() => this.working.delete(item.id));
        }
      } catch (error) {
        problems.push(`${item.key}: ${errorMessage(error)}`);
      }
    }
    return problems;
  }

  start(): void {
    if (this.loop !== null) {
      return;
    }
    this.stopping = false;
    this.loop = this.orphans
      .settle()
      .then(() => this.interactive.pickUp())
      .catch((error: unknown) => this.report('interrupted steps', error))
      .then(() => this.runLoop());
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.detachRuns.abort();
    this.wake();
    await this.loop;
    await Promise.all(this.inFlight);
    this.loop = null;
    this.stopping = false;
    this.detachRuns = new AbortController();
  }

  isWorkingOn(itemId: string): boolean {
    return this.working.has(itemId) || this.interactive.isRunning(itemId);
  }

  wake(): void {
    this.wokenDuringPass = true;
    this.wakeSleeper();
  }

  private async pickUp(item: Item): Promise<Work | null> {
    if (await this.orphans.blocks(item)) {
      return null;
    }
    const team = await this.teamOf(item.teamId);
    const workflow = this.workflowOf(team, item.workflow);
    const { pendingAction } = item;
    if (pendingAction !== null) {
      return { team, retried: false, run: () => this.itemAdvance.runSideStep(team, workflow, item, pendingAction) };
    }
    if (item.splitInto !== null) {
      await this.shaping.completeSplit(item);
      return null;
    }
    const phase = phaseOf(workflow, item.phase);
    if (phase.kind === 'interactive') {
      await this.interactive.enter(team, item, phase);
      return null;
    }
    if (isAutomatic(phase)) {
      return { team, retried: true, run: () => this.itemAdvance.advance(team, workflow, item) };
    }
    const onMessage = decideOnMessage(phase);
    if (onMessage === null || !lastPersonMessageIsNew(await this.deps.store.work.messages(item.id), item.lastSeenMessageId)) {
      return null;
    }
    return {
      team,
      retried: true,
      run: async () => this.itemAdvance.advance(team, workflow, await this.deps.store.work.moveItem(item.id, onMessage, '')),
    };
  }

  private async teamOf(teamId: string): Promise<Team> {
    const team = await this.deps.store.tenancy.team(teamId);
    if (!team) {
      throw new Error(`the store has no team ${teamId}`);
    }
    return team;
  }

  private workflowOf(team: Team, name: string): Workflow {
    return workflowOf(this.deps.workflowsOf(team), name);
  }

  private async runLoop(): Promise<void> {
    while (!this.stopping) {
      this.wokenDuringPass = false;
      await this.pass();
      if (!this.wokenDuringPass && !this.stopping) {
        await this.sleep();
      }
    }
  }

  private async pass(): Promise<void> {
    const items = await this.deps.store.work.activeItemsOfAllTeams().catch((error: unknown) => {
      this.report('store', error);
      return [];
    });
    const now = this.deps.now().getTime();
    for (const item of items) {
      if (this.working.has(item.id) || this.backoff.isWaiting(item.id, now) || this.transientBackoff.isWaiting(item.id, now) || this.stopping) {
        continue;
      }
      try {
        const work = await this.pickUp(item);
        if (work && this.workingCount(item.teamId) < Math.max(1, this.deps.parallelItemsOf(work.team))) {
          this.launch(item, work);
        }
      } catch (error) {
        this.report(item.key, error);
      }
    }
  }

  private launch(item: Item, work: Work): void {
    this.working.set(item.id, item.teamId);
    const running = this.attempt(item, work).then((succeeded) => {
      this.working.delete(item.id);
      this.inFlight.delete(running);
      if (succeeded) {
        this.wake();
      }
    });
    this.inFlight.add(running);
  }

  private async attempt(item: Item, work: Work): Promise<boolean> {
    try {
      await work.run();
      this.backoff.forget(item.id);
      this.transientBackoff.forget(item.id);
      return true;
    } catch (error) {
      this.report(item.key, error);
      if (error instanceof TransientAgentFailure) {
        this.transientBackoff.failed(item.id, this.deps.now().getTime());
        return false;
      }
      if (work.retried && !this.stopping) {
        await this.backOffOrHandOver(item.id, error).catch((problem: unknown) => this.report(item.key, problem));
      }
      return false;
    }
  }

  private async backOffOrHandOver(itemId: string, error: unknown): Promise<void> {
    if (this.backoff.failed(itemId, this.deps.now().getTime()) < FAILURES_BEFORE_HANDOVER) {
      return;
    }
    const { store } = this.deps;
    const item = await store.work.item(itemId);
    if (!item) {
      return;
    }
    const team = await this.teamOf(item.teamId);
    const workflow = this.workflowOf(team, item.workflow);
    const from = phaseOf(workflow, item.phase);
    const target = isAutomatic(from) ? handoverPhase(workflow, from) : undefined;
    if (!target) {
      return;
    }
    this.backoff.forget(itemId);
    const reason = `The ${from.id} phase failed ${FAILURES_BEFORE_HANDOVER} times in a row: ${errorMessage(error)}`;
    const body = target.kind === 'person' && target.form === 'session' ? handoverMessage(item, target, reason, '') : reason;
    await store.work.postMessage({ itemId, author: 'devyard', userId: null, body });
    await store.work.moveItem(itemId, target.id, reason);
  }

  workingCount(teamId: string): number {
    return [...this.working.values()].filter((working) => working === teamId).length;
  }

  private sleep(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, this.deps.pollMs);
      this.wakeSleeper = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  private report(where: string, error: unknown): void {
    if (this.deps.onProblem) {
      this.deps.onProblem(where, error);
      return;
    }
    console.error(`problem: ${where}: ${errorMessage(error)}`);
  }
}
