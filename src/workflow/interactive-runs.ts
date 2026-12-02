import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AgentDetached, TRANSIENT_FAILURES } from '../domain/steps.ts';
import type { AgentProcess, Step } from '../domain/steps.ts';
import type { InteractivePhase } from '../domain/workflow.ts';
import type { AdoptedAgent, AgentRunResult, ChosenAgent } from '../ports/runtime.ts';
import type { TurnOutcome, TurnSessions } from '../sessions/index.ts';
import { errorMessage } from '../shared/errors.ts';
import type { EndedTurn } from './interactive-turn.ts';
import { turnFilesOf } from './interactive-turn.ts';
import type { TurnPrompts } from './interactive-prompts.ts';
import type { StepContext } from './step-runner.ts';
import { PERSON_STOP } from './steers.ts';

export interface SessionTurnStep {
  stepId: string;
}

export interface TurnRun {
  context: StepContext;
  chosen: ChosenAgent;
  phase: InteractivePhase;
  step: Step;
  prompts: TurnPrompts;
}

export interface SessionTurnDependencies {
  sessions: TurnSessions<SessionTurnStep>;
  conversationDir: string;
  awaitOutcome(stepId: string): Promise<TurnOutcome>;
  stop(): void;
}

export async function runSessionTurn({ context, chosen, phase, step, prompts }: TurnRun, deps: SessionTurnDependencies): Promise<EndedTurn> {
  const outcome = deps.awaitOutcome(step.id);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    deps.stop();
  }, chosen.timeoutMs);
  void deps.sessions.ask(deps.conversationDir, {
    agent: chosen,
    workingDir: context.worktreeDir,
    turn: { stepId: step.id },
    promptDir: step.dir,
    facts: '',
    openingPrompt: prompts.opening,
    followUpPrompt: () => prompts.followUp,
    files: turnFilesOf(step.dir),
    openSandbox: () => context.openSandbox(phase.sandbox, step.dir, step.id),
    onSent: (host) => recordHost(context, step, host),
  });
  try {
    return endedOfSession(await outcome, timedOut, step);
  } finally {
    clearTimeout(timer);
  }
}

export function endedOfSession({ end, reason, usage, sessionId, fresh }: TurnOutcome, timedOut: boolean, step: Step): EndedTurn {
  const durationMs = Date.now() - Date.parse(step.startedAt);
  if (end === 'ended') {
    return { state: 'answered', reason, failure: null, usage, durationMs, sessionId, fresh };
  }
  if (end === 'cancelled') {
    return { state: timedOut ? 'timeout' : 'stopped', reason, failure: timedOut ? 'timeout' : null, usage, durationMs, sessionId, fresh };
  }
  return { state: 'failed', reason, failure: end === 'lost' ? 'runtime' : 'agent', usage, durationMs, sessionId, fresh };
}

export async function runBatchTurn(
  turn: TurnRun,
  resumeSession: string,
  signal: AbortSignal,
  detach: AbortSignal,
  adopt?: AdoptedAgent,
): Promise<EndedTurn> {
  const resumed = resumeSession !== '' && adopt === undefined;
  const first = await batchRun(turn, resumed ? turn.prompts.followUp : turn.prompts.opening, resumeSession, signal, detach, adopt);
  const retriesFresh = resumed && first.state === 'failed' && !(first.failure !== null && TRANSIENT_FAILURES.includes(first.failure));
  return retriesFresh ? batchRun(turn, turn.prompts.opening, '', signal, detach) : first;
}

async function batchRun(
  { context, chosen, phase, step }: TurnRun,
  prompt: string,
  resumeSession: string,
  signal: AbortSignal,
  detach: AbortSignal,
  adopt?: AdoptedAgent,
): Promise<EndedTurn> {
  const { runtime, profile, model, effort, timeoutMs } = chosen;
  const logFile = turnFilesOf(step.dir).log;
  const fresh = resumeSession === '' && adopt === undefined;
  if (adopt === undefined) {
    writeFileSync(join(step.dir, 'prompt.md'), prompt);
  }
  const opened = await context.openSandbox(phase.sandbox, step.dir, step.id);
  const startedAt = Date.parse(step.startedAt);
  let run: AgentRunResult;
  try {
    run = await runtime.run({
      profile,
      model,
      effort,
      workingDir: context.worktreeDir,
      prompt,
      promptFile: join(step.dir, 'prompt.md'),
      resumeSession,
      sandbox: opened.sandbox,
      logFile,
      timeoutMs,
      onOutput: () => undefined,
      onStarted: (host) => recordHost(context, step, host),
      signal,
      detach,
      adopt,
    });
  } catch (error) {
    if (error instanceof AgentDetached) {
      throw error;
    }
    const { usage, turns } = runtime.usageOfLog(logFile);
    const stopped = signal.aborted && signal.reason === PERSON_STOP;
    return {
      state: stopped ? 'stopped' : 'failed',
      reason: errorMessage(error),
      failure: stopped ? null : 'runtime',
      usage: turns === null ? [] : usage,
      durationMs: Date.now() - startedAt,
      sessionId: runtime.sessionOf(logFile),
      fresh,
    };
  } finally {
    opened.close();
  }
  const failed = run.failure !== null || run.exitCode !== 0;
  return {
    state: run.failure === 'timeout' ? 'timeout' : failed ? 'failed' : 'answered',
    reason: run.error === '' ? `the agent exited with ${run.exitCode}` : run.error,
    failure: failed ? (run.failure ?? 'agent') : null,
    usage: run.usage,
    durationMs: Date.now() - startedAt,
    sessionId: runtime.sessionOf(logFile),
    fresh,
  };
}

function recordHost({ store }: StepContext, step: Step, host: AgentProcess | null): void {
  if (host !== null) {
    void store.steps.recordProcess(step.id, host).catch(() => undefined);
  }
}
