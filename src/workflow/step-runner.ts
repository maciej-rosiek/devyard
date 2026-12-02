import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { FactoryEvent } from '../domain/events.ts';
import { AgentDetached, FAILED_OUTCOME, TRANSIENT_FAILURES } from '../domain/steps.ts';
import type { FailureClass, Step, StepResult, Usage } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item, Message, SourceComment } from '../domain/work.ts';
import type { AgentRun, AgentRunResult, ChosenAgent, Executor } from '../ports/runtime.ts';
import type { OpenedSandbox } from '../ports/sandbox.ts';
import type { Store } from '../ports/store.ts';
import { readQuestions, readStepResult, resultFileOf } from './contract-files.ts';
import { countDecisionRecords } from './decision-records.ts';
import { runGate } from './gate.ts';
import { SessionSteers } from './session-steers.ts';
import { adoptAgentStep, blankStep, nextStepName, startAgentStep } from './step-start.ts';
import { NO_STEER, PERSON_STOP, PERSON_STOPPED_SUMMARY, STEER_STOP, STEERED_SUMMARY, StoppedByPerson } from './steers.ts';
import type { SteerDelivery } from './steers.ts';
import { errorMessage } from '../shared/errors.ts';

const TOUCH_INTERVAL_MS = 5_000;
const SESSION_SANDBOXES = ['host'];
const CHANGED_WORKTREE_POINT = 'The reviewer changed files of the worktree, which it must not do. Check the diff before you approve.';

export interface AgentRunControl {
  signal: AbortSignal;
  detach: AbortSignal;
  steerLive(steer: () => Promise<boolean>): void;
  done(): void;
}

export interface StepContext {
  store: Store;
  team: Team;
  item: Item;
  worktreeDir: string;
  itemDir: string;
  sourceUrl: string;
  sourceComments: SourceComment[];
  now(): Date;
  agentFor(options: { fast: boolean }): ChosenAgent;
  executor: Executor;
  startAgentRun(): AgentRunControl;
  adoptedStep(phase: string): Promise<Step | undefined>;
  openSandbox(profile: string, stepDir: string, name: string): Promise<OpenedSandbox>;
}

export interface AgentStepSpec {
  phase: string;
  prompt: string;
  fastAgent: boolean;
  round: number;
  gateLog: string;
  evidenceIn: string | null;
  keepsEvidence: boolean;
  readsQuestions: boolean;
  forbidsChanges: boolean;
  continuesSession: boolean;
  sandbox: string;
}

export interface FinishedAgentStep {
  kind: 'finished';
  step: Step;
  result: StepResult;
  item: Item;
  sessionId: string;
  fingerprintBefore: string;
  continuationFailed: boolean;
}

export interface SteeredAgentStep {
  kind: 'steered';
  step: Step;
  item: Item;
  sessionId: string;
  fingerprintBefore: string;
}

interface FinishedCommandStep {
  step: Step;
  passed: boolean;
}

export async function runAgentStep(
  context: StepContext,
  spec: AgentStepSpec,
  delivery: SteerDelivery = NO_STEER,
): Promise<FinishedAgentStep | SteeredAgentStep> {
  const { store, team, worktreeDir, executor } = context;
  const chosen = context.agentFor({ fast: spec.fastAgent });
  const { runtime, profile, model, effort, timeoutMs, quietAfterResultMs } = chosen;
  const adopted = await context.adoptedStep(spec.phase);
  const started = adopted ? adoptAgentStep(context, adopted) : await startAgentStep(context, spec, delivery, chosen);
  const { item, step, stepDir, prompt, contractDir, before, resumeSession } = started;
  const logFile = join(stepDir, 'agent.log');
  const steers = new SessionSteers(
    { store, stepId: step.id, itemId: item.id, worktreeDir },
    (await store.work.messages(item.id)).filter((message) => step.steeredBy.includes(message.id)),
  );
  const opened = await openSandboxOrFail(context, spec.sandbox, stepDir, step);
  const runSession = SESSION_SANDBOXES.includes(opened.sandbox.kind) ? runtime.runSession : null;
  const control = context.startAgentRun();
  if (runSession !== null) {
    control.steerLive(() => steers.steerNow());
  }
  let run: AgentRunResult;
  try {
    const request: AgentRun = {
      profile,
      model,
      effort,
      workingDir: worktreeDir,
      prompt,
      promptFile: join(stepDir, 'prompt.md'),
      resumeSession,
      sandbox: opened.sandbox,
      logFile,
      timeoutMs,
      onOutput: touchThrottled(store, step.id),
      onStarted: (started) => void store.steps.recordProcess(step.id, started).catch(() => undefined),
      signal: control.signal,
      detach: control.detach,
      adopt: started.adopted,
      finishedWhen: { resultFile: resultFileOf(worktreeDir), quietMs: quietAfterResultMs },
    };
    run = runSession === null ? await runtime.run(request) : await runSession(request, steers.turns);
  } catch (error) {
    if (error instanceof AgentDetached) {
      throw error;
    }
    const sessionId = runtime.sessionOf(logFile);
    const stoppedBy = control.signal.aborted ? control.signal.reason : undefined;
    if (stoppedBy === STEER_STOP || stoppedBy === PERSON_STOP) {
      const steered = stoppedBy === STEER_STOP;
      const stopped = await store.steps.finishStep(step.id, {
        state: 'cancelled',
        outcome: steered ? 'steered' : 'stopped',
        failure: null,
        summary: [steered ? STEERED_SUMMARY : PERSON_STOPPED_SUMMARY],
        sessionId,
        endedAt: context.now().toISOString(),
      });
      const logged = runtime.usageOfLog(logFile);
      const durationMs = context.now().getTime() - Date.parse(step.startedAt);
      await store.steps.recordUsage(usageRows(stopped, profile.provider, model, { exitCode: 0, failure: null, error: '', durationMs, ...logged }));
      if (!steered) {
        throw new StoppedByPerson();
      }
      return { kind: 'steered', step: stopped, item, sessionId, fingerprintBefore: before };
    }
    await store.steps.finishStep(step.id, {
      state: 'failed',
      outcome: 'failed',
      failure: 'runtime',
      summary: [errorMessage(error)],
      sessionId,
      endedAt: context.now().toISOString(),
    });
    throw error;
  } finally {
    control.done();
    opened.close();
  }
  const sessionId = runtime.sessionOf(logFile);
  const continuationFailed = started.continued && !existsSync(resultFileOf(worktreeDir)) && !isTransient(run.failure);
  const result = readStepResult(worktreeDir, run);
  const changedWorktree = spec.forbidsChanges && before !== '' && (await executor.fingerprint(worktreeDir, item.repositories)) !== before;
  const reviewPoints = changedWorktree ? [...result.reviewPoints, CHANGED_WORKTREE_POINT] : result.reviewPoints;
  if (spec.keepsEvidence) {
    keepEvidence(join(contractDir, 'evidence'), join(stepDir, 'evidence'));
  }
  writeFileSync(join(stepDir, 'result.json'), `${JSON.stringify({ ...result, reviewPoints }, null, 2)}\n`);
  if (result.message !== '') {
    writeFileSync(join(stepDir, 'message.md'), `${result.message}\n`);
  }
  const questions = spec.readsQuestions ? readQuestions(worktreeDir) : [];
  if (questions.length > 0) {
    writeFileSync(join(stepDir, 'questions.json'), `${JSON.stringify(questions, null, 2)}\n`);
  }

  const failed = result.outcome === FAILED_OUTCOME;
  const finished = await store.steps.finishStep(step.id, {
    state: failed ? 'failed' : 'finished',
    outcome: result.outcome,
    failure: failed ? (run.failure ?? 'agent') : null,
    summary: result.summary,
    reviewPoints,
    questions,
    message: result.message,
    sessionId,
    endedAt: context.now().toISOString(),
  });
  await store.steps.recordUsage(usageRows(finished, profile.provider, model, run));
  const counted = await store.work.changeItem(
    item.id,
    { decisions: countDecisionRecords(worktreeDir, team.settings, item) },
    reportEvent(item.id, result),
  );
  return {
    kind: 'finished',
    step: finished,
    result: { ...result, reviewPoints },
    item: counted,
    sessionId,
    fingerprintBefore: before,
    continuationFailed,
  };
}

export async function runCommandStep(context: StepContext, phase: string, sandboxProfile: string): Promise<FinishedCommandStep> {
  const { store, item } = context;
  const name = await nextStepName(store, item.id, phase);
  const stepDir = join(context.itemDir, 'steps', name);
  mkdirSync(stepDir, { recursive: true });
  const step = await store.steps.startStep(blankStep(item, name, phase, 'command', 1, stepDir, context.now()));
  const opened = await openSandboxOrFail(context, sandboxProfile, stepDir, step);
  const gate = await runGate(context.team.settings.gate, context.worktreeDir, stepDir, opened.sandbox).finally(() => opened.close());
  const passed = gate.every((check) => check.passed);
  const finished = await store.steps.finishStep(step.id, {
    state: passed ? 'finished' : 'failed',
    outcome: passed ? 'passed' : 'failed',
    failure: passed ? null : 'gate',
    summary: gate.map((check) => `${check.name}: ${check.passed ? 'passed' : 'failed'}`),
    gate,
    endedAt: context.now().toISOString(),
  });
  return { step: finished, passed };
}

async function openSandboxOrFail(context: StepContext, profile: string, stepDir: string, step: Step): Promise<OpenedSandbox> {
  try {
    return await context.openSandbox(profile, stepDir, step.id);
  } catch (error) {
    await context.store.steps.finishStep(step.id, {
      state: 'failed',
      outcome: 'failed',
      failure: 'runtime',
      summary: [errorMessage(error)],
      endedAt: context.now().toISOString(),
    });
    throw error;
  }
}

export function lastEvidenceDir(steps: Step[]): string | null {
  return steps.map((step) => join(step.dir, 'evidence')).findLast((dir) => existsSync(dir)) ?? null;
}

function reportEvent(itemId: string, { estimateHours, pullRequests }: StepResult): FactoryEvent | null {
  return estimateHours === null && pullRequests.length === 0 ? null : { type: 'item.reported', itemId, estimateHours, pullRequests };
}

export function threadMessageOf(result: StepResult): string {
  return result.message !== '' ? result.message : result.summary.map((line) => `- ${line}`).join('\n');
}

export function lastPersonMessageIsNew(messages: Message[], lastSeenMessageId: string): boolean {
  const last = messages.at(-1);
  return last !== undefined && last.author === 'person' && last.id !== lastSeenMessageId;
}

export function keepEvidence(from: string, to: string): void {
  if (!existsSync(from)) {
    return;
  }
  cpSync(from, to, {
    recursive: true,
    filter: (source) =>
      !relative(from, source)
        .split(sep)
        .some((part) => part.startsWith('.')),
  });
}

function isTransient(failure: FailureClass | null): boolean {
  return failure !== null && TRANSIENT_FAILURES.includes(failure);
}

function touchThrottled(store: Store, stepId: string): (at: string) => void {
  let lastTouch = 0;
  return (at) => {
    const now = Date.parse(at);
    if (now - lastTouch < TOUCH_INTERVAL_MS) {
      return;
    }
    lastTouch = now;
    void store.steps.touchStep(stepId, at).catch(() => undefined);
  };
}

export function usageRows(step: Step, runtime: string, model: string, run: AgentRunResult): Omit<Usage, 'id' | 'createdAt'>[] {
  const reported =
    run.usage.length > 0
      ? run.usage
      : [
          {
            model,
            inputTokens: null,
            outputTokens: null,
            cacheReadTokens: null,
            cacheWriteTokens: null,
            costUsd: null,
            costSource: 'unknown' as const,
          },
        ];
  return reported.map((usage, index) => ({
    ...usage,
    stepId: step.id,
    itemId: step.itemId,
    teamId: step.teamId,
    userId: null,
    runtime,
    turns: index === 0 ? run.turns : null,
    durationMs: index === 0 ? run.durationMs : null,
  }));
}
