import type { Kysely } from 'kysely';
import type { Attachment } from '../domain/attachments.ts';
import type { AttachmentRepository } from '../ports/store.ts';
import type { AttachmentTable, Database } from './database.ts';

function attachmentFromRow(row: AttachmentTable): Attachment {
  return {
    id: row.id,
    teamId: row.team_id,
    itemId: row.item_id,
    messageId: row.message_id,
    chat: row.chat,
    name: row.name,
    mediaType: row.media_type,
    size: row.size,
    path: row.path,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export function attachmentRepository(db: Kysely<Database>): AttachmentRepository {
  return {
    async saveAttachment(attachment) {
      await db
        .insertInto('attachments')
        .values({
          id: attachment.id,
          team_id: attachment.teamId,
          item_id: attachment.itemId,
          message_id: attachment.messageId,
          chat: attachment.chat,
          name: attachment.name,
          media_type: attachment.mediaType,
          size: attachment.size,
          path: attachment.path,
          created_by: attachment.createdBy,
          created_at: attachment.createdAt,
        })
        .execute();
    },

    async attachment(attachmentId) {
      const row = await db.selectFrom('attachments').selectAll().where('id', '=', attachmentId).executeTakeFirst();
      return row === undefined ? undefined : attachmentFromRow(row);
    },

    async attachmentsOfItem(itemId) {
      const rows = await db.selectFrom('attachments').selectAll().where('item_id', '=', itemId).orderBy('created_at').execute();
      return rows.map(attachmentFromRow);
    },

    async linkAttachment(attachmentId, link) {
      await db
        .updateTable('attachments')
        .set({ item_id: link.itemId, message_id: link.messageId, chat: link.chat, path: link.path })
        .where('id', '=', attachmentId)
        .execute();
    },

    async stagedBefore(before) {
      const rows = await db
        .selectFrom('attachments')
        .selectAll()
        .where('message_id', 'is', null)
        .where('chat', 'is', null)
        .where('created_at', '<', before)
        .execute();
      return rows.map(attachmentFromRow);
    },

    async deleteAttachment(attachmentId) {
      await db.deleteFrom('attachments').where('id', '=', attachmentId).execute();
    },
  };
}
