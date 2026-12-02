import { basename, extname } from 'node:path';

const MAX_NAME_LENGTH = 120;
const UNSAFE = /[^A-Za-z0-9._-]+/g;

const MEDIA_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.log': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.html': 'text/html',
  '.zip': 'application/zip',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export function safeFileName(name: string): string {
  const cleaned = basename(name.replaceAll('\\', '/'))
    .replace(UNSAFE, '-')
    .replace(/^[.-]+/, '')
    .slice(-MAX_NAME_LENGTH);
  return cleaned === '' ? 'file' : cleaned;
}

export function mediaTypeOf(name: string, declared: string): string {
  const trimmed = declared.trim();
  return trimmed !== '' ? trimmed : (MEDIA_TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream');
}

export function isInlineMedia(mediaType: string): boolean {
  return mediaType.startsWith('image/') || mediaType.startsWith('video/') || mediaType === 'application/pdf' || mediaType.startsWith('text/plain');
}

export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${count}-${name}`;
  });
}
