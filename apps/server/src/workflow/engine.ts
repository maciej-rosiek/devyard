import { FAILED_OUTCOME } from '../domain/steps.ts';
import type { Step, StepResult } from '../domain/steps.ts';
import type { DecisionCounts } from '../domain/work.ts';
import type { AgentPhase, CommandPhase, Guard, InteractivePhase, Move, Phase, PersonAction, PersonPhase, Workflow } from '../domain/workflow.ts';

interface ItemFacts {
  counters: Record<string, number>;
  decisions: DecisionCounts;
}

export interface MoveDecision {
  to: string;
  reason: string;
  counters: Record<string, number>;
}

interface PersonActionDecision {
  action: PersonAction;
  to: string | null;
  workflow: string | null;
  runs: string | null;
  counters: Record<string, number>;
}

interface GuardFacts extends ItemFacts {
  questions: number;
  expectedRounds: number;
}

export function decideAfterAgent(phase: AgentPhase, result: StepResult, facts: ItemFacts): MoveDecision {
  const move = phase.outcomes[result.outcome];
  if (!move) {
    return {
      to: phase.otherwise,
      reason:
        result.outcome === FAILED_OUTCOME && result.reason !== ''
          ? result.reason
          : `The ${phase.id} step gave the outcome ${result.outcome}, which belongs to another step.`,
      counters: facts.counters,
    };
  }
  const guardFacts = {
    ...facts,
    questions: result.questions,
    expectedRounds: result.expectedRounds,
  };
  const roundsReason = (limit: number, counter: string): string =>
    `The item had ${limit} ${wordsOf(counter)}, and the ${phase.id} step gave the outcome ${result.outcome} again.`;
  return follow(move, guardFacts, roundsReason, result.reason);
}

export function decideAfterCommand(phase: CommandPhase, passed: boolean, facts: ItemFacts): MoveDecision {
  const guardFacts = { ...facts, questions: 0, expectedRounds: 0 };
  const roundsReason = (limit: number, counter: string): string => `The ${phase.id} failed in ${limit} ${wordsOf(counter)}.`;
  return follow(passed ? phase.onPass : phase.onFail, guardFacts, roundsReason, '');
}

export function decidePersonAction(phase: PersonPhase | InteractivePhase, actionId: string, counters: Record<string, number>): PersonActionDecision {
  const action = phase.actions.find((candidate) => candidate.id === actionId);
  if (!action) {
    throw new Error(`the phase ${phase.id} has no action ${actionId}`);
  }
  return {
    action,
    to: action.to,
    workflow: action.workflow ?? null,
    runs: action.runs,
    counters: action.workflow ? {} : withReset(counters, action.resetCounters),
  };
}

export function failedAgentPhase(workflow: Workflow, steps: Step[]): AgentPhase | null {
  const last = steps.at(-1);
  if (last === undefined || last.kind !== 'agent' || last.state !== 'failed') {
    return null;
  }
  const phase = workflow.phases.find((candidate) => candidate.id === last.phase);
  return phase?.kind === 'agent' ? phase : null;
}

export function decideOnMessage(phase: Phase): string | null {
  return phase.kind === 'person' ? phase.onMessage : null;
}

export function workflowOf(workflows: Workflow[], name: string): Workflow {
  const workflow = workflows.find((candidate) => candidate.name === name);
  if (!workflow) {
    throw new Error(`Devyard has no workflow ${name}`);
  }
  return workflow;
}

export function phaseOf(workflow: Workflow, phaseId: string): Phase {
  const phase = workflow.phases.find((candidate) => candidate.id === phaseId);
  if (!phase) {
    throw new Error(`the workflow ${workflow.name} has no phase ${phaseId}`);
  }
  return phase;
}

export function handoverPhase(workflow: Workflow, from: Phase): Phase | undefined {
  const sessionPhase = workflow.phases.find((candidate) => candidate.kind === 'person' && candidate.form === 'session');
  const fallback = from.kind === 'agent' ? workflow.phases.find((candidate) => candidate.id === from.otherwise) : undefined;
  return sessionPhase ?? fallback ?? workflow.phases.find((candidate) => candidate.kind === 'person');
}

export function isAutomatic(phase: Phase): boolean {
  return phase.kind === 'agent' || phase.kind === 'command';
}

function follow(move: Move, facts: GuardFacts, roundsReason: (limit: number, counter: string) => string, reason: string): MoveDecision {
  const failure = move.guards.map((guard) => guardFailure(guard, facts, roundsReason)).find((found) => found !== null);
  if (failure) {
    return { to: move.fallback, reason: failure, counters: facts.counters };
  }
  const reset = withReset(facts.counters, move.resetCounters);
  const counters = move.incrementCounter === null ? reset : { ...reset, [move.incrementCounter]: (reset[move.incrementCounter] ?? 0) + 1 };
  return { to: move.to, reason, counters };
}

function guardFailure(guard: Guard, facts: GuardFacts, roundsReason: (limit: number, counter: string) => string): string | null {
  switch (guard.kind) {
    case 'maxRounds':
      return (facts.counters[guard.counter] ?? 0) >= guard.limit ? roundsReason(guard.limit, guard.counter) : null;
    case 'maxExpectedRounds':
      return facts.expectedRounds > guard.limit
        ? `The agent expects ${facts.expectedRounds} rounds of questions. The limit for inline questions is ${guard.limit} rounds.`
        : null;
    case 'maxQuestions':
      return facts.questions > guard.limit ? `This round has ${facts.questions} questions. The limit for one inline round is ${guard.limit}.` : null;
    case 'noOpenDecisions':
      return facts.decisions.open > 0 ? `The step is done, but ${facts.decisions.open} decision records are open.` : null;
  }
}

function withReset(counters: Record<string, number>, names: string[]): Record<string, number> {
  return Object.fromEntries(Object.entries(counters).filter(([name]) => !names.includes(name)));
}

function wordsOf(counter: string): string {
  return counter.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
}
