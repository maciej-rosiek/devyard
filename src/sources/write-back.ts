import type { FactoryEvent, ItemField } from '../domain/events.ts';
import type { ArchiveKind, Item, PullRequestReport, Source, SourceRef, SourceUpdate, SourceUpdateAnswer } from '../domain/work.ts';
import type { Phase } from '../domain/workflow.ts';
import type { SourceFacts } from '../ports/source.ts';
import type { Store } from '../ports/store.ts';
import { sourceAdapterFor } from './registry.ts';
import { archiveUpdateOf, factsOf, hasUpdates, moveUpdateOf, pendingUpdateOf, startUpdateOf, writesWithoutAsking } from './source-updates.ts';
import type { MomentUpdate } from './source-updates.ts';
import { errorMessage } from '../shared/errors.ts';

type PhaseOf = (teamId: string, workflow: string, phaseId: string) => Phase | undefined;

interface SourceWriteBackDependencies {
  store: Store;
  phaseOf: PhaseOf;
  eventsPerPass?: number;
  attemptsPerEvent?: number;
}

export interface SourceWriteBack {
  pass(): Promise<void>;
}

const WRITE_BACK_LISTENER = 'source-write-back';

interface LinkedItem {
  item: Item;
  link: SourceRef;
  source: Source;
}

export function createSourceWriteBack({ store, phaseOf, eventsPerPass = 50, attemptsPerEvent = 3 }: SourceWriteBackDependencies): SourceWriteBack {
  const failedAttemptsOfEvent = new Map<number, number>();
  let running: Promise<void> | undefined;

  async function linkedItem(itemId: string): Promise<LinkedItem | undefined> {
    const item = await store.work.item(itemId);
    const source = item?.source ? await store.intake.source(item.source.sourceId) : undefined;
    return item?.source && source && item.takeOver.sharesSourceOf === null ? { item, link: item.source, source } : undefined;
  }

  async function apply({ source, link }: LinkedItem, facts: SourceFacts): Promise<void> {
    await sourceAdapterFor(source.kind).apply(source, link.externalId, facts);
  }

  async function writeStatus(linked: LinkedItem, facts: SourceFacts & { status: string }): Promise<void> {
    const { item, link } = linked;
    if (facts.status === '' || facts.status === link.writtenStatus) {
      return;
    }
    await apply(linked, facts);
    await store.work.changeItem(item.id, { source: { ...link, writtenStatus: facts.status } }, null);
  }

  async function writeMove(linked: LinkedItem, to: string, answer: SourceUpdateAnswer | undefined): Promise<void> {
    const phase = phaseOf(linked.item.teamId, linked.item.workflow, to);
    if (!hasUpdates(linked.source)) {
      await writeStatus(linked, { status: phase?.sourceStatus ?? '' });
      return;
    }
    await proposeOrWrite(linked, moveUpdateOf(linked.source, to, phase), answer);
  }

  async function writeStart(linked: LinkedItem): Promise<void> {
    const start = startUpdateOf(linked.source);
    if (start !== undefined && !start.update.ask) {
      await writeUpdate(linked, start.update);
    }
  }

  async function proposeOrWrite(linked: LinkedItem, momentUpdate: MomentUpdate | undefined, answer: SourceUpdateAnswer | undefined): Promise<void> {
    if (momentUpdate === undefined || answer === 'skip') {
      return;
    }
    if (writesWithoutAsking(momentUpdate, answer)) {
      await writeUpdate(linked, momentUpdate.update);
      return;
    }
    const { item } = linked;
    await store.work.changeItem(
      item.id,
      { pendingSourceUpdate: pendingUpdateOf(linked.source, momentUpdate) },
      { type: 'item.changed', itemId: item.id },
    );
  }

  async function writeUpdate(linked: LinkedItem, update: Pick<SourceUpdate, 'status' | 'assignee'>, archived?: ArchiveKind): Promise<void> {
    await apply(linked, { ...factsOf(update), ...(archived === undefined ? {} : { archived }) });
    if (update.status !== '') {
      await store.work.changeItem(linked.item.id, { source: { ...linked.link, writtenStatus: update.status } }, null);
      await changeAcceptedEntry(linked, { sourceStatus: update.status });
    }
  }

  async function writeArchive(linked: LinkedItem, answer: SourceUpdateAnswer | undefined): Promise<void> {
    if (linked.item.pendingSourceUpdate !== null) {
      await store.work.changeItem(linked.item.id, { pendingSourceUpdate: null }, { type: 'item.changed', itemId: linked.item.id });
    }
    const kind = linked.item.archived?.kind;
    if (answer === 'skip') {
      return;
    }
    const momentUpdate = kind ? archiveUpdateOf(linked.source, kind) : undefined;
    if (momentUpdate !== undefined) {
      if (writesWithoutAsking(momentUpdate, answer)) {
        await writeUpdate(linked, momentUpdate.update, kind);
      }
      return;
    }
    if (kind) {
      await writeStatus(linked, { status: sourceAdapterFor(linked.source.kind).archiveStatus(linked.source, kind), archived: kind });
    }
  }

  async function writePickedStatus(linked: LinkedItem, status: string): Promise<void> {
    await apply(linked, { status });
    await store.work.changeItem(linked.item.id, { source: { ...linked.link, writtenStatus: status } }, null);
    await changeAcceptedEntry(linked, { sourceStatus: status });
  }

  async function writeReports(linked: LinkedItem, estimateHours: number | null, pullRequests: PullRequestReport[]): Promise<void> {
    const { item, link } = linked;
    const reported = link.reports ?? { estimateHours: null, pullRequestUrls: [] };
    const sendsEstimate = estimateHours !== null && estimateHours !== reported.estimateHours;
    const newPullRequests = pullRequests.filter((pullRequest) => !reported.pullRequestUrls.includes(pullRequest.url));
    if (!sendsEstimate && newPullRequests.length === 0) {
      return;
    }
    await apply(linked, {
      ...(sendsEstimate ? { estimateHours } : {}),
      ...(newPullRequests.length > 0 ? { pullRequests: newPullRequests } : {}),
    });
    const reports = {
      estimateHours: sendsEstimate ? estimateHours : reported.estimateHours,
      pullRequestUrls: [...reported.pullRequestUrls, ...newPullRequests.map((pullRequest) => pullRequest.url)],
    };
    await store.work.changeItem(item.id, { source: { ...link, reports } }, null);
  }

  async function writeChange(linked: LinkedItem, fields: ItemField[]): Promise<void> {
    const { item } = linked;
    const { writeBack } = linked.source;
    const sendsTitle = writeBack.title && fields.includes('title') && item.title !== '';
    const sendsDescription = writeBack.description && fields.includes('description') && item.description !== '';
    if (!sendsTitle && !sendsDescription) {
      return;
    }
    await apply(linked, {
      ...(sendsTitle ? { title: item.title } : {}),
      ...(sendsDescription ? { description: item.description } : {}),
    });
    await changeAcceptedEntry(linked, {
      ...(sendsTitle ? { title: item.title } : {}),
      ...(sendsDescription ? { body: item.description } : {}),
    });
  }

  async function changeAcceptedEntry({ item, link }: LinkedItem, changes: { title?: string; body?: string; sourceStatus?: string }): Promise<void> {
    const accepted = await store.intake.inbox(item.teamId, ['accepted']);
    const entry = accepted.find((candidate) => candidate.sourceId === link.sourceId && candidate.externalId === link.externalId);
    if (entry) {
      const { teamId, sourceId, watchId, externalId, url, title, body, sourceStatus, sourceUpdatedAt, properties, issueKey, parentId, group, owner } =
        entry;
      await store.intake.upsertInboxEntry({
        teamId,
        sourceId,
        watchId,
        externalId,
        url,
        title,
        body,
        sourceStatus,
        sourceUpdatedAt,
        properties,
        issueKey,
        parentId,
        group,
        owner,
        ...changes,
      });
    }
  }

  async function writeBack(event: FactoryEvent): Promise<void> {
    const sends =
      event.type === 'item.created' ||
      event.type === 'item.sourceUpdateApproved' ||
      event.type === 'item.moved' ||
      event.type === 'item.archived' ||
      event.type === 'item.reported' ||
      event.type === 'item.sourceStatusPicked' ||
      (event.type === 'item.changed' && event.fields !== undefined);
    const linked = sends ? await linkedItem(event.itemId) : undefined;
    if (!linked) {
      return;
    }
    if (event.type === 'item.created') {
      await writeStart(linked);
    } else if (event.type === 'item.sourceUpdateApproved') {
      await writeUpdate(linked, event);
    } else if (event.type === 'item.moved' && !linked.item.archived) {
      await writeMove(linked, event.to, event.sourceUpdate);
    } else if (event.type === 'item.archived') {
      await writeArchive(linked, event.sourceUpdate);
    } else if (event.type === 'item.changed') {
      await writeChange(linked, event.fields ?? []);
    } else if (event.type === 'item.reported') {
      await writeReports(linked, event.estimateHours, event.pullRequests);
    } else if (event.type === 'item.sourceStatusPicked') {
      await writePickedStatus(linked, event.status);
    }
  }

  async function runPass(): Promise<void> {
    const events = await store.events.unhandledEvents(WRITE_BACK_LISTENER, eventsPerPass);
    for (const { id, event } of events) {
      try {
        await writeBack(event);
        failedAttemptsOfEvent.delete(id);
      } catch (error) {
        const attempts = (failedAttemptsOfEvent.get(id) ?? 0) + 1;
        console.error(
          `problem: the source write-back of event ${id} (${event.type}) failed, attempt ${attempts} of ${attemptsPerEvent}: ${errorMessage(error)}`,
        );
        if (attempts < attemptsPerEvent) {
          failedAttemptsOfEvent.set(id, attempts);
          continue;
        }
        console.error(`problem: the source write-back gives up on event ${id} (${event.type}) after ${attempts} attempts`);
        failedAttemptsOfEvent.delete(id);
      }
      await store.events.markHandled(WRITE_BACK_LISTENER, id);
    }
  }

  return {
    pass() {
      running ??= runPass().finally(() => {
        running = undefined;
      });
      return running;
    },
  };
}
