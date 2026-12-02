import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ITEM_ATTACHMENTS } from '../domain/attachments.ts';
import type { Attachment } from '../domain/attachments.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { Store } from '../ports/store.ts';
import { mediaTypeOf, safeFileName } from './file-names.ts';

const STAGED_DIR = '_attachments';
const STAGED_DAYS = 1;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface UploadedFile {
  name: string;
  mediaType: string;
  content: Blob;
}

export class AttachmentRefused extends Error {}

interface AttachmentServiceDependencies {
  store: Store;
  runsDir: string;
  now?: () => Date;
}

export interface AttachmentService {
  upload(team: Team, userId: string, files: UploadedFile[], item: Item | null): Promise<Attachment[]>;
  usable(team: Team, ids: string[], itemId: string | null): Promise<Attachment[]>;
  attachToItem(team: Team, item: Item, attachments: Attachment[], messageId: string | null): Promise<void>;
  attachToChat(chat: string, attachments: Attachment[]): Promise<Attachment[]>;
  ofItem(itemId: string): Promise<Attachment[]>;
  ofTeam(team: Team, attachmentId: string): Promise<Attachment | undefined>;
  removeStaleStaged(): Promise<number>;
}

export function createAttachmentService({ store, runsDir, now = () => new Date() }: AttachmentServiceDependencies): AttachmentService {
  async function teamDir(team: Team): Promise<string> {
    const organization = await store.tenancy.organization(team.organizationId);
    if (!organization) {
      throw new Error(`the store has no organization ${team.organizationId}`);
    }
    return join(runsDir, organization.slug, team.slug);
  }

  async function itemAttachmentsDir(team: Team, item: Item): Promise<string> {
    return join(await teamDir(team), item.key, 'attachments');
  }

  return {
    async upload(team, userId, files, item) {
      const baseDir = item ? await itemAttachmentsDir(team, item) : join(await teamDir(team), STAGED_DIR);
      const saved: Attachment[] = [];
      for (const file of files) {
        const id = randomUUID();
        const name = safeFileName(file.name);
        const path = join(baseDir, id, name);
        mkdirSync(dirname(path), { recursive: true });
        await writeFile(path, file.content.stream());
        const attachment: Attachment = {
          id,
          teamId: team.id,
          itemId: item?.id ?? null,
          messageId: null,
          chat: null,
          name,
          mediaType: mediaTypeOf(name, file.mediaType),
          size: file.content.size,
          path,
          createdBy: userId,
          createdAt: now().toISOString(),
        };
        await store.attachments.saveAttachment(attachment);
        saved.push(attachment);
      }
      return saved;
    },

    async usable(team, ids, itemId) {
      const unique = [...new Set(ids)];
      const found = await Promise.all(unique.map((id) => store.attachments.attachment(id)));
      return found.map((attachment, index) => {
        const staged = attachment && attachment.messageId === null && attachment.chat === null;
        const ownItem = attachment?.itemId === null || attachment?.itemId === itemId;
        if (!attachment || attachment.teamId !== team.id || !staged || !ownItem) {
          throw new AttachmentRefused(`the attachment ${unique[index] ?? ''} is not a new upload of this team`);
        }
        return attachment;
      });
    },

    async attachToItem(team, item, attachments, messageId) {
      const targetDir = await itemAttachmentsDir(team, item);
      for (const attachment of attachments) {
        const path = attachment.itemId === item.id ? attachment.path : join(targetDir, attachment.id, attachment.name);
        if (path !== attachment.path && existsSync(attachment.path)) {
          mkdirSync(dirname(path), { recursive: true });
          renameSync(attachment.path, path);
          rmSync(dirname(attachment.path), { recursive: true, force: true });
        }
        await store.attachments.linkAttachment(attachment.id, { itemId: item.id, messageId: messageId ?? ITEM_ATTACHMENTS, chat: null, path });
      }
    },

    async attachToChat(chat, attachments) {
      for (const attachment of attachments) {
        await store.attachments.linkAttachment(attachment.id, { itemId: attachment.itemId, messageId: null, chat, path: attachment.path });
      }
      return attachments.map((attachment) => ({ ...attachment, chat }));
    },

    async ofItem(itemId) {
      return (await store.attachments.attachmentsOfItem(itemId)).filter((attachment) => attachment.messageId !== null);
    },

    async ofTeam(team, attachmentId) {
      const attachment = await store.attachments.attachment(attachmentId);
      return attachment?.teamId === team.id ? attachment : undefined;
    },

    async removeStaleStaged() {
      const stale = await store.attachments.stagedBefore(new Date(now().getTime() - STAGED_DAYS * DAY_MS).toISOString());
      for (const attachment of stale) {
        rmSync(dirname(attachment.path), { recursive: true, force: true });
        await store.attachments.deleteAttachment(attachment.id);
      }
      return stale.length;
    },
  };
}
