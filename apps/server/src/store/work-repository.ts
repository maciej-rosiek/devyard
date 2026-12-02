import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Item } from '../domain/work.ts';
import type { WorkRepository } from '../ports/store.ts';
import type { Database, Dialect } from './database.ts';
import { appendEvent } from './event-repository.ts';
import { toJson } from './json-columns.ts';
import { itemFromRow, itemToRow, messageFromRow } from './rows.ts';

async function requireItem(db: Kysely<Database>, itemId: string, lockFor: Dialect | null = null): Promise<Item> {
  const row = await db
    .selectFrom('items')
    .selectAll()
    .where('id', '=', itemId)
    .$if(lockFor === 'postgres', (query) => query.forUpdate())
    .executeTakeFirst();
  if (row === undefined) {
    throw new Error(`the store has no item ${itemId}`);
  }
  return itemFromRow(row);
}

async function writeItem(db: Kysely<Database>, item: Item): Promise<void> {
  const { id, ...row } = itemToRow(item);
  await db.updateTable('items').set(row).where('id', '=', id).execute();
}

export function workRepository(db: Kysely<Database>, dialect: Dialect): WorkRepository {
  return {
    async createItem(newItem) {
      const now = new Date().toISOString();
      const item: Item = { ...newItem, id: randomUUID(), createdAt: now, updatedAt: now };
      await db.transaction().execute(async (transaction) => {
        await transaction.insertInto('items').values(itemToRow(item)).execute();
        await appendEvent(transaction, item.teamId, { type: 'item.created', itemId: item.id });
      });
      return item;
    },

    async item(itemId) {
      const row = await db.selectFrom('items').selectAll().where('id', '=', itemId).executeTakeFirst();
      return row === undefined ? undefined : itemFromRow(row);
    },

    async itemByKey(teamId, key) {
      const row = await db.selectFrom('items').selectAll().where('team_id', '=', teamId).where('key', '=', key).executeTakeFirst();
      return row === undefined ? undefined : itemFromRow(row);
    },

    async items(teamId, { archived }) {
      const rows = await db
        .selectFrom('items')
        .selectAll()
        .where('team_id', '=', teamId)
        .where('archived', archived ? 'is not' : 'is', null)
        .orderBy('key')
        .execute();
      return rows.map(itemFromRow);
    },

    async activeItemsOfAllTeams() {
      const rows = await db.selectFrom('items').selectAll().where('archived', 'is', null).orderBy('team_id').orderBy('key').execute();
      return rows.map(itemFromRow);
    },

    async changeItem(itemId, changes, event) {
      return db.transaction().execute(async (transaction) => {
        const changed: Item = { ...(await requireItem(transaction, itemId, dialect)), ...changes, updatedAt: new Date().toISOString() };
        await writeItem(transaction, changed);
        if (event !== null) {
          await appendEvent(transaction, changed.teamId, event);
        }
        return changed;
      });
    },

    async moveItem(itemId, to, note, sourceUpdate) {
      return db.transaction().execute(async (transaction) => {
        const item = await requireItem(transaction, itemId, dialect);
        const moved: Item = { ...item, phase: to, note, updatedAt: new Date().toISOString() };
        await writeItem(transaction, moved);
        await appendEvent(transaction, item.teamId, {
          type: 'item.moved',
          itemId,
          from: item.phase,
          to,
          note,
          ...(sourceUpdate === undefined ? {} : { sourceUpdate }),
        });
        return moved;
      });
    },

    async postMessage({ itemId, author, userId, body, createdAt, steer }) {
      return db.transaction().execute(async (transaction) => {
        const { teamId } = await requireItem(transaction, itemId, dialect);
        const last = await transaction
          .selectFrom('messages')
          .select('position')
          .where('item_id', '=', itemId)
          .orderBy('position', 'desc')
          .limit(1)
          .executeTakeFirst();
        const row = {
          id: randomUUID(),
          item_id: itemId,
          position: (last?.position ?? 0) + 1,
          author,
          user_id: userId,
          body,
          steer: steer === undefined ? null : toJson(steer),
          created_at: createdAt ?? new Date().toISOString(),
        };
        await transaction.insertInto('messages').values(row).execute();
        await appendEvent(transaction, teamId, { type: 'message.posted', itemId, messageId: row.id });
        return messageFromRow(row);
      });
    },

    async setSteerState(messageIds, state) {
      if (messageIds.length === 0) {
        return;
      }
      await db.transaction().execute(async (transaction) => {
        const rows = await transaction.selectFrom('messages').selectAll().where('id', 'in', messageIds).execute();
        for (const row of rows) {
          const message = messageFromRow(row);
          if (message.steer !== null) {
            await transaction
              .updateTable('messages')
              .set({ steer: toJson({ ...message.steer, state }) })
              .where('id', '=', row.id)
              .execute();
          }
        }
        const itemIds = [...new Set(rows.map((row) => row.item_id))];
        for (const itemId of itemIds) {
          const { teamId } = await requireItem(transaction, itemId, dialect);
          await appendEvent(transaction, teamId, { type: 'item.changed', itemId });
        }
      });
    },

    async messages(itemId) {
      const rows = await db.selectFrom('messages').selectAll().where('item_id', '=', itemId).orderBy('position').execute();
      return rows.map(messageFromRow);
    },
  };
}
