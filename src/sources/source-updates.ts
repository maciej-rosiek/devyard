import type { ArchiveKind, PendingSourceUpdate, Source, SourceUpdate, SourceUpdateAnswer } from '../domain/work.ts';
import type { Phase } from '../domain/workflow.ts';
import type { SourceFacts } from '../ports/source.ts';

export const START_MOMENT = 'start';
const DONE_MOMENT = 'done';

export interface MomentUpdate {
  moment: string;
  update: SourceUpdate;
}

export function hasUpdates(source: Source): boolean {
  return Object.keys(source.updates).length > 0;
}

export function startUpdateOf(source: Source): MomentUpdate | undefined {
  const update = source.updates[START_MOMENT];
  return update === undefined ? undefined : { moment: START_MOMENT, update };
}

export function moveUpdateOf(source: Source, to: string, phase: Phase | undefined): MomentUpdate | undefined {
  const ofPhase = source.updates[to];
  if (ofPhase !== undefined) {
    return { moment: to, update: ofPhase };
  }
  const ofDone = phase?.kind === 'done' ? source.updates[DONE_MOMENT] : undefined;
  return ofDone === undefined ? undefined : { moment: DONE_MOMENT, update: ofDone };
}

export function archiveUpdateOf(source: Source, kind: ArchiveKind): MomentUpdate | undefined {
  const update = source.updates[kind];
  return update === undefined ? undefined : { moment: kind, update };
}

export function writesWithoutAsking({ update }: MomentUpdate, answer: SourceUpdateAnswer | undefined): boolean {
  return !update.ask || answer === 'apply';
}

export function pendingUpdateOf(source: Source, { moment, update }: MomentUpdate, now: Date = new Date()): PendingSourceUpdate {
  return { moment, sourceName: source.name, status: update.status, assignee: update.assignee, proposedAt: now.toISOString() };
}

export function factsOf({ status, assignee }: Pick<SourceUpdate, 'status' | 'assignee'>): SourceFacts {
  return { ...(status === '' ? {} : { status }), ...(assignee === '' ? {} : { assignee }) };
}
