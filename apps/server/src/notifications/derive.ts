import type { FactoryEvent } from '../domain/events.ts';
import type { NotificationKind } from '../domain/notifications.ts';
import type { Step } from '../domain/steps.ts';
import type { Phase } from '../domain/workflow.ts';
import type { Store } from '../ports/store.ts';

export type PhaseOf = (teamId: string, workflow: string, phaseId: string) => Phase | undefined;

export interface DerivedNotification {
  itemId: string;
  kind: NotificationKind;
  text: string;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

async function waitingText(store: Store, itemId: string, phase: Phase, note: string): Promise<string> {
  if (phase.kind !== 'person') {
    return '';
  }
  if (phase.form === 'questions') {
    const asked = (await store.steps.steps(itemId)).findLast((step) => step.kind === 'agent' && step.questions.length > 0);
    return `asks ${plural(asked?.questions.length ?? 0, 'question')}`;
  }
  if (phase.form === 'spec-review') {
    return 'is ready for spec review';
  }
  if (phase.form === 'code-review') {
    return 'is ready for code review';
  }
  const why = note === '' ? '' : `: ${note}`;
  return phase.form === 'session' ? `needs a local session${why}` : `waits in ${phase.title}${why}`;
}

export async function notificationOf(store: Store, phaseOf: PhaseOf, teamId: string, event: FactoryEvent): Promise<DerivedNotification | null> {
  if (event.type === 'item.moved') {
    const item = await store.work.item(event.itemId);
    const phase = item && item.archived === null ? phaseOf(teamId, item.workflow, event.to) : undefined;
    if (!item || phase?.kind !== 'person') {
      return null;
    }
    return { itemId: item.id, kind: 'waiting', text: await waitingText(store, item.id, phase, event.note) };
  }
  if (event.type === 'step.finished') {
    const steps = await store.steps.steps(event.itemId);
    const step = steps.find((candidate) => candidate.id === event.stepId);
    if (step && step.state !== 'failed') {
      return turnEndNote(store, phaseOf, teamId, step, steps);
    }
    if (!step || step.kind !== 'agent' || step.state !== 'failed' || step.failure === 'gate') {
      return null;
    }
    const reason = step.summary[0] ?? '';
    return { itemId: step.itemId, kind: 'failed', text: `${step.phase} failed (${step.failure ?? 'other'})${reason === '' ? '' : `: ${reason}`}` };
  }
  if (event.type === 'step.stalled') {
    const step = (await store.steps.steps(event.itemId)).find((candidate) => candidate.id === event.stepId);
    if (step?.state !== 'running') {
      return null;
    }
    return {
      itemId: step.itemId,
      kind: 'stalled',
      text: `the agent of ${step.name} has printed nothing for ${plural(event.quietMinutes, 'minute')}. Steer it or stop it.`,
    };
  }
  return null;
}

async function turnEndNote(store: Store, phaseOf: PhaseOf, teamId: string, step: Step, steps: Step[]): Promise<DerivedNotification | null> {
  const item = await store.work.item(step.itemId);
  const phase = item && item.archived === null && item.phase === step.phase ? phaseOf(teamId, item.workflow, step.phase) : undefined;
  const anotherTurnRuns = steps.some((other) => other.state === 'running' && other.phase === step.phase);
  if (phase?.kind !== 'interactive' || anotherTurnRuns) {
    return null;
  }
  return { itemId: step.itemId, kind: 'waiting', text: `waits in ${phase.title}: the agent ${step.state === 'cancelled' ? 'stopped' : 'answered'}` };
}
