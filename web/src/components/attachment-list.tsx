import { Download, File as FileIcon } from 'lucide-react';
import { attachmentUrl } from '../api/client.ts';
import { teamParams, useTeamRef } from '../api/queries.ts';
import { cn } from '../lib/cn.ts';
import { formatBytes } from '../lib/format.ts';

interface ListedAttachment {
  id: string;
  name: string;
  mediaType: string;
  size: number;
  url?: string;
}

export function AttachmentList({ attachments, className }: { attachments: ListedAttachment[]; className?: string }) {
  const team = useTeamRef();
  if (attachments.length === 0) return null;
  const urlOf = (attachment: ListedAttachment) => attachment.url ?? attachmentUrl({ params: teamParams(team) }, attachment.id);
  const images = attachments.filter((attachment) => attachment.mediaType.startsWith('image/'));
  const files = attachments.filter((attachment) => !attachment.mediaType.startsWith('image/'));
  return (
    <div className={cn('mt-2 flex flex-col gap-2', className)}>
      {images.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {images.map((image) => (
            <a
              key={image.id}
              href={urlOf(image)}
              target="_blank"
              rel="noreferrer"
              title={`${image.name}, ${formatBytes(image.size)}. Open it full size`}
              className="block overflow-hidden rounded-md border border-border bg-muted"
            >
              <img src={urlOf(image)} alt={image.name} className="max-h-40 max-w-64 object-contain" />
            </a>
          ))}
        </div>
      ) : null}
      {files.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {files.map((file) => (
            <a
              key={file.id}
              href={urlOf(file)}
              download={file.name}
              className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs hover:bg-hover"
            >
              <FileIcon className="size-3.5 text-muted-foreground" />
              <span className="max-w-56 truncate font-medium">{file.name}</span>
              <span className="text-muted-foreground">{formatBytes(file.size)}</span>
              <Download className="size-3.5 text-muted-foreground" />
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
