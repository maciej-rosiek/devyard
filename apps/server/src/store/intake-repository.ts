import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Kysely } from 'kysely';
import type { InboxEntry } from '../domain/work.ts';
import type { IntakeRepository } from '../ports/store.ts';
import type { Database } from './database.ts';
import { appendEvent } from './event-repository.ts';
import { toJson } from './json-columns.ts';
import { inboxEntryFromRow, sourceFromRow, watchFromRow } from './rows.ts';

type SeenEntry = Parameters<IntakeRepository['upsertInboxEntry']>[0];

function sameContent(stored: InboxEntry, seen: SeenEntry): boolean {
  return isDeepStrictEqual(
    [
      stored.watchId,
      stored.url,
      stored.title,
      stored.body,
      stored.sourceStatus,
      stored.sourceUpdatedAt,
      stored.properties,
      stored.issueKey,
      stored.parentId,
      stored.group,
      stored.owner,
    ],
    [
      seen.watchId,
      seen.url,
      seen.title,
      seen.body,
      seen.sourceStatus,
      seen.sourceUpdatedAt,
      seen.properties,
      seen.issueKey,
      seen.parentId,
      seen.group,
      seen.owner,
    ],
  );
}

async function requireInboxEntry(db: Kysely<Database>, entryId: string): Promise<InboxEntry> {
  const row = await db.selectFrom('inbox_entries').selectAll().where('id', '=', entryId).executeTakeFirst();
  if (row === undefined) {
    throw new Error(`the store has no inbox entry ${entryId}`);
  }
  return inboxEntryFromRow(row);
}

export function intakeRepository(db: Kysely<Database>): IntakeRepository {
  return {
    async upsertSource({ id, teamId, kind, name, config, updates, writeBack }, position = 0) {
      const row = { team_id: teamId, kind, name, config: toJson(config), updates: toJson(updates), write_back: toJson(writeBack), position };
      await db
        .insertInto('sources')
        .values({ id, ...row })
        .onConflict((conflict) => conflict.column('id').doUpdateSet(row))
        .execute();
    },

    async sources(teamId) {
      const rows = await db.selectFrom('sources').selectAll().where('team_id', '=', teamId).orderBy('position').orderBy('name').execute();
      return rows.map(sourceFromRow);
    },

    async source(sourceId) {
      const row = await db.selectFrom('sources').selectAll().where('id', '=', sourceId).executeTakeFirst();
      return row === undefined ? undefined : sourceFromRow(row);
    },

    async upsertWatch(watch) {
      const row = {
        team_id: watch.teamId,
        source_id: watch.sourceId,
        name: watch.name,
        filter: toJson(watch.filter),
        workflow: watch.workflow,
        auto_accept: watch.autoAccept ? 1 : 0,
        enabled: watch.enabled ? 1 : 0,
        poll_minutes: watch.pollMinutes,
      };
      await db
        .insertInto('watches')
        .values({ id: watch.id, ...row, last_polled_at: watch.lastPolledAt })
        .onConflict((conflict) => conflict.column('id').doUpdateSet(row))
        .execute();
    },

    async watches(teamId) {
      const rows = await db.selectFrom('watches').selectAll().where('team_id', '=', teamId).orderBy('name').execute();
      return rows.map(watchFromRow);
    },

    async allEnabledWatches() {
      const rows = await db.selectFrom('watches').selectAll().where('enabled', '=', 1).orderBy('team_id').orderBy('name').execute();
      return rows.map(watchFromRow);
    },

    async markPolled(watchId, at) {
      await db.updateTable('watches').set({ last_polled_at: at }).where('id', '=', watchId).execute();
    },

    async upsertInboxEntry(seen) {
      return db.transaction().execute(async (transaction) => {
        const storedRow = await transaction
          .selectFrom('inbox_entries')
          .selectAll()
          .where('source_id', '=', seen.sourceId)
          .where('external_id', '=', seen.externalId)
          .executeTakeFirst();
        const stored = storedRow === undefined ? undefined : inboxEntryFromRow(storedRow);
        if (stored !== undefined && sameContent(stored, seen)) {
          return stored;
        }
        const now = new Date().toISOString();
        const entry: InboxEntry =
          stored === undefined
            ? { ...seen, id: randomUUID(), comments: [], state: 'new', itemId: null, seenAt: now, readAt: null, updatedAt: now }
            : { ...stored, ...seen, updatedAt: now };
        const content = {
          watch_id: entry.watchId,
          url: entry.url,
          title: entry.title,
          body: entry.body,
          source_status: entry.sourceStatus,
          source_updated_at: entry.sourceUpdatedAt,
          properties: toJson(entry.properties),
          issue_key: entry.issueKey,
          parent_external_id: entry.parentId,
          issue_group: entry.group === null ? null : toJson(entry.group),
          owner: entry.owner,
          updated_at: entry.updatedAt,
        };
        if (stored === undefined) {
          await transaction
            .insertInto('inbox_entries')
            .values({
              id: entry.id,
              team_id: entry.teamId,
              source_id: entry.sourceId,
              external_id: entry.externalId,
              state: entry.state,
              item_id: entry.itemId,
              seen_at: entry.seenAt,
              read_at: entry.readAt,
              ...content,
            })
            .execute();
        } else {
          await transaction.updateTable('inbox_entries').set(content).where('id', '=', entry.id).execute();
        }
        await appendEvent(transaction, entry.teamId, { type: 'inbox.changed', entryId: entry.id });
        return entry;
      });
    },

    async saveInboxRead(entryId, body, comments, readAt) {
      return db.transaction().execute(async (transaction) => {
        const entry: InboxEntry = { ...(await requireInboxEntry(transaction, entryId)), body, comments, readAt, updatedAt: new Date().toISOString() };
        await transaction
          .updateTable('inbox_entries')
          .set({ body, comments: toJson(comments), read_at: readAt, updated_at: entry.updatedAt })
          .where('id', '=', entryId)
          .execute();
        await appendEvent(transaction, entry.teamId, { type: 'inbox.changed', entryId });
        return entry;
      });
    },

    async inbox(teamId, states) {
      if (states.length === 0) {
        return [];
      }
      const rows = await db
        .selectFrom('inbox_entries')
        .selectAll()
        .where('team_id', '=', teamId)
        .where('state', 'in', states)
        .orderBy('seen_at', 'desc')
        .execute();
      return rows.map(inboxEntryFromRow);
    },

    async inboxEntry(entryId) {
      const row = await db.selectFrom('inbox_entries').selectAll().where('id', '=', entryId).executeTakeFirst();
      return row === undefined ? undefined : inboxEntryFromRow(row);
    },

    async setInboxState(entryId, state, itemId) {
      return db.transaction().execute(async (transaction) => {
        const entry: InboxEntry = { ...(await requireInboxEntry(transaction, entryId)), state, itemId, updatedAt: new Date().toISOString() };
        await transaction
          .updateTable('inbox_entries')
          .set({ state, item_id: itemId, updated_at: entry.updatedAt })
          .where('id', '=', entryId)
          .execute();
        await appendEvent(transaction, entry.teamId, { type: 'inbox.changed', entryId });
        return entry;
      });
    },
  };
}
