import type { Attachment } from '../domain/attachments.ts';
import { ITEM_ATTACHMENTS } from '../domain/attachments.ts';
import type { AttachmentView, TeamRef } from './contract.ts';

export function attachmentView(teamRef: TeamRef, attachment: Pick<Attachment, 'id' | 'name' | 'mediaType' | 'size'>): AttachmentView {
  return {
    id: attachment.id,
    name: attachment.name,
    mediaType: attachment.mediaType,
    size: attachment.size,
    url: `/api/orgs/${encodeURIComponent(teamRef.organization)}/teams/${encodeURIComponent(teamRef.team)}/attachments/${encodeURIComponent(attachment.id)}`,
  };
}

export function attachmentsOfMessage(teamRef: TeamRef, attachments: Attachment[], messageId: string): AttachmentView[] {
  return attachments.filter((attachment) => attachment.messageId === messageId).map((attachment) => attachmentView(teamRef, attachment));
}

export function attachmentsOfItem(teamRef: TeamRef, attachments: Attachment[]): AttachmentView[] {
  return attachmentsOfMessage(teamRef, attachments, ITEM_ATTACHMENTS);
}
