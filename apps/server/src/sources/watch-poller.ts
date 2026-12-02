import { INBOX_STATES, needsSourceRead } from '../domain/work.ts';
import type { InboxEntry, Watch } from '../domain/work.ts';
import type { Store } from '../ports/store.ts';
import type { InboxService } from './inbox.ts';
import { sourceAdapterFor } from './registry.ts';
import { errorMessage } from '../shared/errors.ts';

interface WatchPollerDependencies {
  store: Store;
  inbox: InboxService;
  autoAcceptUserId: string;
  now?: () => Date;
}

export interface WatchPoller {
  pollDue(): Promise<void>;
  refresh(teamId: string): Promise<void>;
}

export function createWatchPoller({ store, inbox, autoAcceptUserId, now = () => new Date() }: WatchPollerDependencies): WatchPoller {
  const pollOfWatch = new Map<string, Promise<void>>();

  function isDue(watch: Watch): boolean {
    return watch.lastPolledAt === null || now().getTime() - new Date(watch.lastPolledAt).getTime() >= watch.pollMinutes * 60_000;
  }

  async function knownEntries(teamId: string): Promise<Map<string, InboxEntry>> {
    const entries = await store.intake.inbox(teamId, [...INBOX_STATES]);
    return new Map(entries.map((entry) => [refKey(entry.sourceId, entry.externalId), entry]));
  }

  async function pollWatch(watch: Watch): Promise<void> {
    const source = await store.intake.source(watch.sourceId);
    if (!source) {
      throw new Error(`the source ${watch.sourceId} of the watch ${watch.name} does not exist`);
    }
    const issues = await sourceAdapterFor(source.kind).poll(source, watch);
    const known = await knownEntries(watch.teamId);
    for (const { key, parentId, group, owner, comments: _comments, ...issue } of issues) {
      const previous = known.get(refKey(source.id, issue.externalId));
      const entry = await store.intake.upsertInboxEntry({
        ...issue,
        issueKey: key ?? null,
        parentId: parentId ?? null,
        group: group ?? null,
        owner: owner ?? null,
        body: issue.body || (previous?.body ?? ''),
        teamId: watch.teamId,
        sourceId: source.id,
        watchId: watch.id,
      });
      if (previous) {
        await followSourceEdit(previous, entry);
      }
      if (entry.state === 'accepted' && needsSourceRead(entry)) {
        await readAccepted(entry);
      }
      if (watch.autoAccept && entry.state === 'new') {
        await inbox.accept(entry.id, watch.workflow, autoAcceptUserId);
      }
    }
  }

  async function readAccepted(entry: InboxEntry): Promise<void> {
    const item = entry.itemId ? await store.work.item(entry.itemId) : undefined;
    if (!item || item.archived !== null) {
      return;
    }
    try {
      await followSourceEdit(entry, await inbox.read(entry.id));
    } catch (error) {
      console.error(`problem: the poll could not read ${entry.externalId} again: ${errorMessage(error)}`);
    }
  }

  async function followSourceEdit(previous: InboxEntry, current: InboxEntry): Promise<void> {
    const item = previous.itemId ? await store.work.item(previous.itemId) : undefined;
    if (!item) {
      return;
    }
    const changes = {
      ...(current.title !== previous.title && item.title === previous.title ? { title: current.title } : {}),
      ...(current.body !== previous.body && item.description === previous.body ? { description: current.body } : {}),
    };
    if (Object.keys(changes).length > 0) {
      await store.work.changeItem(item.id, changes, { type: 'item.changed', itemId: item.id });
    }
  }

  function pollOnce(watch: Watch): Promise<void> {
    const running = pollOfWatch.get(watch.id);
    if (running) {
      return running;
    }
    const reportProblem = (error: unknown) => {
      console.error(`problem: the poll of the watch ${watch.name} failed: ${errorMessage(error)}`);
    };
    const poll = pollWatch(watch)
      .catch(reportProblem)
      .then(() => store.intake.markPolled(watch.id, now().toISOString()))
      .catch(reportProblem)
      .finally(() => {
        pollOfWatch.delete(watch.id);
      });
    pollOfWatch.set(watch.id, poll);
    return poll;
  }

  return {
    async pollDue() {
      const watches = await store.intake.allEnabledWatches();
      await Promise.all(watches.filter(isDue).map(pollOnce));
    },

    async refresh(teamId) {
      const watches = await store.intake.watches(teamId);
      await Promise.all(watches.filter((watch) => watch.enabled).map(pollOnce));
    },
  };
}

function refKey(sourceId: string, externalId: string): string {
  return `${sourceId}\n${externalId}`;
}
