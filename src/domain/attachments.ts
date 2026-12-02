export interface Attachment {
  id: string;
  teamId: string;
  itemId: string | null;
  messageId: string | null;
  chat: string | null;
  name: string;
  mediaType: string;
  size: number;
  path: string;
  createdBy: string;
  createdAt: string;
}

export const ITEM_ATTACHMENTS = 'item';

export const ATTACHMENTS_NOTICE =
  'Attachments are files that a person added to a message or to the item. Read each listed file before you act on the message: an image is a screenshot, look at it; a text, a log or a document, read it.';

export function attachmentLine(path: string, attachment: Pick<Attachment, 'mediaType' | 'size'>): string {
  return `- ${path} (${attachment.mediaType}, ${readableSize(attachment.size)})`;
}

function readableSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
