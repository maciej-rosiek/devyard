import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { NotificationRepository } from '../ports/store.ts';
import type { Database } from './database.ts';
import { parseEnum } from './json-columns.ts';

export function notificationRepository(db: Kysely<Database>): NotificationRepository {
  return {
    async addNotification(notification) {
      await db
        .insertInto('notifications')
        .values({
          id: randomUUID(),
          team_id: notification.teamId,
          item_id: notification.itemId,
          event_id: notification.eventId,
          kind: notification.kind,
          text: notification.text,
          created_at: notification.createdAt,
        })
        .onConflict((conflict) => conflict.column('event_id').doNothing())
        .execute();
    },

    async notificationsFor(teamId, userId, limit) {
      const rows = await db
        .selectFrom('notifications')
        .leftJoin('notification_reads', (join) =>
          join.onRef('notification_reads.notification_id', '=', 'notifications.id').on('notification_reads.user_id', '=', userId),
        )
        .selectAll('notifications')
        .select('notification_reads.user_id as reader')
        .where('notifications.team_id', '=', teamId)
        .orderBy('notifications.created_at', 'desc')
        .orderBy('notifications.event_id', 'desc')
        .limit(limit)
        .execute();
      return rows.map((row) => ({
        id: row.id,
        teamId: row.team_id,
        itemId: row.item_id,
        eventId: row.event_id,
        kind: parseEnum.notificationKind(row.kind),
        text: row.text,
        createdAt: row.created_at,
        read: row.reader !== null,
      }));
    },

    async markRead(userId, notificationIds) {
      if (notificationIds.length === 0) {
        return;
      }
      await db
        .insertInto('notification_reads')
        .values(notificationIds.map((notificationId) => ({ user_id: userId, notification_id: notificationId })))
        .onConflict((conflict) => conflict.columns(['user_id', 'notification_id']).doNothing())
        .execute();
    },
  };
}
