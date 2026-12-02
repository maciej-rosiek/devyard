import type { Kysely } from 'kysely';
import type { FactoryEvent } from '../domain/events.ts';
import type { EventRepository } from '../ports/store.ts';
import type { Database } from './database.ts';
import { toJson } from './json-columns.ts';
import { eventFromRow } from './rows.ts';

export async function appendEvent(db: Kysely<Database>, teamId: string, event: FactoryEvent): Promise<void> {
  await db
    .insertInto('events')
    .values({ team_id: teamId, type: event.type, payload: toJson(event), created_at: new Date().toISOString() })
    .execute();
}

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function eventRepository(db: Kysely<Database>): EventRepository {
  return {
    async eventsAfter(afterId, limit) {
      const rows = await db.selectFrom('events').selectAll().where('id', '>', afterId).orderBy('id').limit(limit).execute();
      return rows.map(eventFromRow);
    },

    async unhandledEvents(listener, limit) {
      const retainedSince = new Date(Date.now() - RETENTION_MS).toISOString();
      const rows = await db
        .selectFrom('events')
        .selectAll()
        .where('created_at', '>=', retainedSince)
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('event_marks')
                .select('event_marks.event_id')
                .where('event_marks.listener', '=', listener)
                .whereRef('event_marks.event_id', '=', 'events.id'),
            ),
          ),
        )
        .orderBy('id')
        .limit(limit)
        .execute();
      return rows.map(eventFromRow);
    },

    async markHandled(listener, eventId) {
      await db
        .insertInto('event_marks')
        .values({ listener, event_id: eventId })
        .onConflict((conflict) => conflict.columns(['listener', 'event_id']).doNothing())
        .execute();
    },

    async lastEventId() {
      const last = await db.selectFrom('events').select('id').orderBy('id', 'desc').limit(1).executeTakeFirst();
      return last?.id ?? 0;
    },
  };
}
