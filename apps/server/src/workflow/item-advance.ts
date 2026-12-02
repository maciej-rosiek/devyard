import { join } from 'node:path';
import { ITEM_FIELDS } from '../domain/events.ts';
import type { ItemField } from '../domain/events.ts';
import { AgentDetached, STOPPED_STEP_SUMMARY, TRANSIENT_FAILURES, TRANSIENT_RETRIES, TransientAgentFailure } from '../domain/steps.ts';
import type { Step, StepResult } from '../domain/steps.ts';
import { unknownRepositories } from '../domain/tenancy.ts';
import type { Organization, Team } from '../domain/tenancy.ts';
import type { Item, Message, SourceComment } from '../domain/work.ts';
import type { Phase, Workflow } from '../domain/workflow.ts';
import type { CodeHost } from '../ports/code-host.ts';
import type { ChosenAgent, EnvironmentRequest, Executor } from '../ports/runtime.ts';
import type { OpenedSandbox, SandboxOpening } from '../ports/sandbox.ts';
import type { Store } from '../ports/store.ts';
import { decideAfterAgent, decideAfterCommand, handoverPhase, isAutomatic, phaseOf } from './engine.ts';
import type { MoveDecision } from './engine.ts';
import { failedGateLog } from './gate.ts';
import { environmentUp } from './item-environment.ts';
import { branchName } from './item-names.ts';

import { topBranches } from './pull-request-stacks.ts';
import { lastEvidenceDir, runAgentStep, runCommandStep, threadMessageOf } from './step-runner.ts';
import { PERSON_STOPPED_SUMMARY, StoppedByPerson } from './steers.ts';
import type { AgentRunControl, AgentStepSpec, FinishedAgentStep, StepContext } from './step-runner.ts';
import { PullRequestTakeOver } from './take-over.ts';
import { handoverMessage } from './thread-messages.ts';

interface ItemAdvanceDependencies {
  store: Store;
  agentFor(team: Team, options: { fast: boolean }): ChosenAgent;
  executorFor(team: Team): Executor;
  codeHostFor(team: Team): CodeHost;
  runsDir: string;
  now(): Date;
  startAgentRun(itemId: string): AgentRunControl;
  adoptedStep(item: Item, phase: string): Promise<Step | undefined>;
  sandboxFor(team: Team, request: SandboxOpening): Promise<OpenedSandbox>;
  isStopping(): boolean;
}

export class ItemAdvance {
  private readonly deps: ItemAdvanceDependencies;
  private readonly takeOver: PullRequestTakeOver;
  private worktreeQueue: Promise<unknown> = Promise.resolve();

  constructor(deps: ItemAdvanceDependencies) {
    this.deps = deps;
    this.takeOver = new PullRequestTakeOver({ store: deps.store, codeHostFor: deps.codeHostFor, now: deps.now });
  }

  async advance(team: Team, workflow: Workflow, start: Item): Promise<void> {
    try {
      await this.advanceItem(team, workflow, start);
    } catch (error) {
      if (!(error instanceof AgentDetached)) {
        throw error;
      }
    }
  }

  private async advanceItem(team: Team, workflow: Workflow, start: Item): Promise<void> {
    const { store } = this.deps;
    let item = await this.takeOver.check(team, workflow, this.deps.executorFor(team), start);
    let reporting: StepResult | null = null;
    let gateLog = '';
    for (;;) {
      const phase = phaseOf(workflow, item.phase);
      let decision: MoveDecision;
      if (phase.kind === 'agent') {
        let finished: FinishedAgentStep;
        try {
          finished = await this.runSteerable(team, item, {
            phase: phase.id,
            prompt: phase.prompt,
            fastAgent: phase.fastAgent,
            round: await this.roundOf(item, phase.id, phase.counter),
            gateLog,
            evidenceIn: phase.usesEvidence ? lastEvidenceDir(await store.steps.steps(item.id)) : null,
            keepsEvidence: phase.keepsEvidence,
            readsQuestions: phase.readsQuestions,
            forbidsChanges: phase.forbidsChanges,
            continuesSession: phase.continuesSession,
            sandbox: phase.sandbox,
          });
        } catch (error) {
          if (!(error instanceof StoppedByPerson)) {
            throw error;
          }
          await this.handOverAfterStop(workflow, phase, item);
          return;
        }
        await this.retryWhenTransient(finished.item, phase.id);
        gateLog = '';
        item = phase.takeItemChanges ? await this.takeItemChanges(team, finished.item, finished.result) : finished.item;
        item = await this.takeSplitProposal(item, finished.result);
        reporting = phase.forbidsChanges ? reporting : finished.result;
        decision = decideAfterAgent(phase, finished.result, item);
      } else if (phase.kind === 'command' && phase.checks === 'none') {
        decision = decideAfterCommand(phase, true, item);
      } else if (phase.kind === 'command') {
        const finished = await runCommandStep(await this.contextOf(team, item), phase.id, phase.sandbox ?? '');
        if (!finished.passed) {
          gateLog = failedGateLog(finished.step.gate, finished.step.dir);
          reporting = null;
        }
        decision = decideAfterCommand(phase, finished.passed, item);
      } else {
        return;
      }
      const target = phaseOf(workflow, decision.to);
      item = await store.work.changeItem(item.id, { counters: decision.counters }, null);
      if (!isAutomatic(target)) {
        await this.postStopMessage(item, target, decision.reason, reporting);
        await this.keepQueuedSteers(item.id);
      }
      item = await store.work.moveItem(item.id, target.id, decision.reason);
      if (!isAutomatic(target) || this.deps.isStopping()) {
        return;
      }
    }
  }

  async runSideStep(team: Team, workflow: Workflow, item: Item, sideStepId: string): Promise<void> {
    const { store } = this.deps;
    try {
      const sideStep = workflow.sideSteps.find((candidate) => candidate.id === sideStepId);
      if (!sideStep) {
        throw new Error(`the workflow ${workflow.name} has no side step ${sideStepId}`);
      }
      const steps = await store.steps.steps(item.id);
      const finished = await this.runSteerable(team, item, {
        phase: sideStep.id,
        prompt: sideStep.prompt,
        fastAgent: sideStep.fastAgent,
        round: steps.filter((step) => step.phase === sideStep.id).length + 1,
        gateLog: '',
        evidenceIn: sideStep.usesEvidence ? lastEvidenceDir(steps) : null,
        keepsEvidence: false,
        readsQuestions: false,
        forbidsChanges: false,
        continuesSession: false,
        sandbox: sideStep.sandbox,
      }).catch((error: unknown) => {
        if (error instanceof StoppedByPerson) {
          return null;
        }
        throw error;
      });
      if (finished !== null) {
        await this.retryWhenTransient(finished.item, sideStep.id);
        await this.finishSideStep(team, sideStep.takeItemChanges, finished);
      }
    } catch (error) {
      if (error instanceof AgentDetached) {
        return;
      }
      if (error instanceof TransientAgentFailure) {
        throw error;
      }
      await store.work.changeItem(item.id, { pendingAction: null }, { type: 'item.changed', itemId: item.id });
      throw error;
    }
    await store.work.changeItem(item.id, { pendingAction: null }, { type: 'item.changed', itemId: item.id });
  }

  private async retryWhenTransient(item: Item, phase: string): Promise<void> {
    const steps = (await this.deps.store.steps.steps(item.id)).filter((step) => step.phase === phase);
    const last = steps.at(-1);
    if (last === undefined || last.state !== 'failed' || last.failure === null || !TRANSIENT_FAILURES.includes(last.failure)) {
      return;
    }
    const lastOther = steps.findLastIndex((step) => step.state !== 'failed' || step.failure === null || !TRANSIENT_FAILURES.includes(step.failure));
    const inARow = steps.length - 1 - lastOther;
    if (inARow <= TRANSIENT_RETRIES) {
      throw new TransientAgentFailure(last.name, last.failure, inARow);
    }
  }

  private async finishSideStep(team: Team, takesItemChanges: boolean, finished: FinishedAgentStep): Promise<void> {
    const { store } = this.deps;
    const item = finished.item;
    const changed = takesItemChanges ? await this.takeItemChanges(team, finished.item, finished.result) : finished.item;
    await this.takeSplitProposal(changed, finished.result);
    const message = threadMessageOf(finished.result);
    if (message !== '') {
      await store.work.postMessage({
        itemId: item.id,
        author: 'devyard',
        userId: null,
        body: message,
      });
    }
  }

  private async runSteerable(team: Team, start: Item, firstSpec: AgentStepSpec): Promise<FinishedAgentStep> {
    let item = start;
    let spec = firstSpec;
    let resumeSession = '';
    let fingerprintBefore: string | null = null;
    for (;;) {
      const steers = await this.queuedSteers(item.id);
      const run = await runAgentStep(await this.contextOf(team, item), spec, { steers, resumeSession, fingerprintBefore });
      item = run.item;
      fingerprintBefore = run.fingerprintBefore;
      const freshRun = run.kind === 'finished' && run.continuationFailed && !this.deps.isStopping();
      spec = freshRun ? { ...spec, continuesSession: false } : spec;
      resumeSession = freshRun ? '' : run.sessionId;
      if (run.kind === 'finished' && !freshRun && (this.deps.isStopping() || (await this.queuedSteers(item.id)).length === 0)) {
        return run;
      }
      if (this.deps.isStopping()) {
        throw new Error(STOPPED_STEP_SUMMARY);
      }
    }
  }

  private async queuedSteers(itemId: string): Promise<Message[]> {
    return (await this.deps.store.work.messages(itemId)).filter((message) => message.steer?.state === 'queued');
  }

  private async keepQueuedSteers(itemId: string): Promise<void> {
    const queued = await this.queuedSteers(itemId);
    await this.deps.store.work.setSteerState(
      queued.map((message) => message.id),
      'kept',
    );
  }

  async recordStop(workflow: Workflow, item: Item, step: Step): Promise<void> {
    await this.deps.store.steps.finishStep(step.id, {
      state: 'cancelled',
      outcome: 'stopped',
      failure: null,
      summary: [PERSON_STOPPED_SUMMARY],
      endedAt: this.deps.now().toISOString(),
    });
    if (item.pendingAction === step.phase) {
      await this.deps.store.work.changeItem(item.id, { pendingAction: null }, { type: 'item.changed', itemId: item.id });
    } else if (item.phase === step.phase && phaseOf(workflow, step.phase).kind !== 'interactive') {
      await this.handOverAfterStop(workflow, phaseOf(workflow, step.phase), item);
    }
  }

  private async handOverAfterStop(workflow: Workflow, from: Phase, item: Item): Promise<void> {
    const target = handoverPhase(workflow, from);
    const reason = 'A person stopped the step.';
    await this.deps.store.work.postMessage({ itemId: item.id, author: 'devyard', userId: null, body: reason });
    await this.keepQueuedSteers(item.id);
    if (target !== undefined) {
      await this.deps.store.work.moveItem(item.id, target.id, reason);
    }
  }

  private async postStopMessage(item: Item, target: Phase, reason: string, reporting: StepResult | null): Promise<void> {
    const handover = reason !== '' && target.kind === 'person' && target.form === 'session';
    const body = handover ? handoverMessage(item, target, reason, reporting?.message ?? '') : reporting ? threadMessageOf(reporting) : '';
    if (body !== '') {
      await this.deps.store.work.postMessage({
        itemId: item.id,
        author: 'devyard',
        userId: null,
        body,
      });
    }
  }

  private async takeSplitProposal(item: Item, result: StepResult): Promise<Item> {
    if (result.split.length === 0 || item.splitInto !== null) {
      return item;
    }
    const proposedSplit = { children: result.split, proposedAt: new Date().toISOString() };
    return this.deps.store.work.changeItem(item.id, { proposedSplit }, { type: 'item.changed', itemId: item.id });
  }

  private async takeItemChanges(team: Team, item: Item, result: StepResult): Promise<Item> {
    const unknown = unknownRepositories(team, result.repositories);
    if (unknown.length > 0) {
      throw new Error(
        `the ${item.key} step named repositories the team ${team.slug} does not have: ${unknown.join(', ')}. It has: ${team.settings.repositories.map(({ name }) => name).join(', ')}`,
      );
    }
    const changes = {
      title: result.title !== '' ? result.title : item.title,
      description: result.description !== '' ? result.description : item.description,
      repositories: result.repositories.length > 0 ? result.repositories : item.repositories,
    };
    const fields: ItemField[] = ITEM_FIELDS.filter((field) => String(changes[field]) !== String(item[field]));
    if (fields.length === 0) {
      return item;
    }
    return this.deps.store.work.changeItem(item.id, changes, { type: 'item.changed', itemId: item.id, fields });
  }

  private async roundOf(item: Item, phaseId: string, counter: string | null): Promise<number> {
    if (counter !== null) {
      return (item.counters[counter] ?? 0) + 1;
    }
    const steps = await this.deps.store.steps.steps(item.id);
    return steps.filter((step) => step.phase === phaseId).length + 1;
  }

  async itemDirOf(team: Team, item: Item): Promise<string> {
    return join(this.deps.runsDir, (await this.organizationOf(team)).slug, team.slug, item.key);
  }

  async contextOf(team: Team, stored: Item): Promise<StepContext> {
    const { store, now, agentFor, executorFor } = this.deps;
    const item = await this.takeOver.dropClosed(team, stored);
    const organization = await this.organizationOf(team);
    const executor = executorFor(team);
    const branch = item.branch !== '' ? item.branch : branchName(team.settings.branchTemplate, item);
    const worktreeDir = await this.ensureWorktree(executor, {
      organizationSlug: organization.slug,
      teamSlug: team.slug,
      itemKey: item.key,
      branch,
      repositories: item.repositories,
      repositoryBranches: repositoryBranchesOf(item),
    });
    const current = branch === item.branch ? item : await store.work.changeItem(item.id, { branch }, { type: 'item.changed', itemId: item.id });
    const itemDir = await this.itemDirOf(team, item);
    await environmentUp(team.settings.environment, current, worktreeDir, itemDir);
    return {
      store,
      team,
      item: current,
      worktreeDir,
      itemDir,
      sourceUrl: item.source?.url ?? '',
      sourceComments: await sourceCommentsOf(store, item),
      now,
      agentFor: (options) => agentFor(team, options),
      executor,
      startAgentRun: () => this.deps.startAgentRun(item.id),
      adoptedStep: (phase) => this.deps.adoptedStep(current, phase),
      openSandbox: (profile, stepDir, name) => this.deps.sandboxFor(team, { profile, item: current, worktreeDir, readOnlyDirs: [stepDir], name }),
    };
  }

  private async organizationOf(team: Team): Promise<Organization> {
    const organization = await this.deps.store.tenancy.organization(team.organizationId);
    if (!organization) {
      throw new Error(`the store has no organization ${team.organizationId}`);
    }
    return organization;
  }

  private ensureWorktree(executor: Executor, request: EnvironmentRequest): Promise<string> {
    const ensured = this.worktreeQueue.then(() => executor.ensure(request));
    this.worktreeQueue = ensured.catch(() => undefined);
    return ensured;
  }
}

async function sourceCommentsOf(store: Store, { teamId, source }: Item): Promise<SourceComment[]> {
  if (source === null) {
    return [];
  }
  const accepted = await store.intake.inbox(teamId, ['accepted']);
  return accepted.find((entry) => entry.sourceId === source.sourceId && entry.externalId === source.externalId)?.comments ?? [];
}

export function repositoryBranchesOf({ takeOver }: Item): Record<string, string> {
  return Object.fromEntries(Object.entries(topBranches(takeOver.pullRequests)).filter(([repository]) => repository !== takeOver.rootRepository));
}
