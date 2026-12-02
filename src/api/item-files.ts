import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import type { Step } from '../domain/steps.ts';
import { existingFileInside } from '../shared/files.ts';

const STEPS_PREFIX = 'steps/';
const EVIDENCE_DIR = 'evidence';
const RANGE = /^bytes=(\d*)-(\d*)$/;

const MEDIA_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.webm', 'video/webm'],
  ['.mp4', 'video/mp4'],
]);

const TEXT_TYPES = new Map([
  ['.json', 'application/json'],
  ['.md', 'text/markdown'],
  ['.html', 'text/plain'],
]);

interface EvidenceFile {
  path: string;
  kind: 'image' | 'video';
}

export function stepFiles(step: Step): string[] {
  if (step.dir === '' || !existsSync(step.dir)) {
    return [];
  }
  return readdirSync(step.dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
}

export function evidenceOf(step: Step): EvidenceFile[] {
  const dir = join(step.dir, EVIDENCE_DIR);
  if (step.dir === '' || !existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .flatMap((entry) => {
      const type = MEDIA_TYPES.get(extname(entry.name).toLowerCase());
      const path = `${STEPS_PREFIX}${step.name}/${EVIDENCE_DIR}/${relative(dir, join(entry.parentPath, entry.name))}`;
      return type ? [{ path, kind: type.startsWith('video/') ? ('video' as const) : ('image' as const) }] : [];
    })
    .sort((left, right) => left.path.localeCompare(right.path));
}

export function stepFile(steps: Step[], path: string): string | undefined {
  if (!path.startsWith(STEPS_PREFIX)) {
    return undefined;
  }
  const [stepName = '', ...rest] = path.slice(STEPS_PREFIX.length).split('/');
  const step = steps.find((candidate) => candidate.name === stepName);
  return step && step.dir !== '' ? existingFileInside(step.dir, rest.join('/')) : undefined;
}

const MOCK_TYPES = new Map([
  ['.html', 'text/html'],
  ['.css', 'text/css'],
  ['.js', 'text/javascript'],
  ['.mjs', 'text/javascript'],
  ['.json', 'application/json'],
  ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'],
]);

const MOCK_SANDBOX = 'sandbox allow-scripts allow-popups allow-forms';

export function mockFileResponse(file: string, range: string | undefined): Response {
  const type = MOCK_TYPES.get(extname(file).toLowerCase());
  if (!type) {
    return fileResponse(file, range);
  }
  return new Response(readFileSync(file), {
    headers: {
      'content-type': type.startsWith('text/') ? `${type}; charset=utf-8` : type,
      'content-security-policy': MOCK_SANDBOX,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

export function fileResponse(file: string, range: string | undefined): Response {
  const extension = extname(file).toLowerCase();
  const mediaType = MEDIA_TYPES.get(extension);
  if (!mediaType) {
    const type = TEXT_TYPES.get(extension) ?? 'text/plain';
    return new Response(readFileSync(file, 'utf8'), { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' } });
  }
  return mediaResponse(file, mediaType, range);
}

function mediaResponse(file: string, type: string, range: string | undefined): Response {
  const size = statSync(file).size;
  const match = range ? RANGE.exec(range) : null;
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  if (!match || size === 0) {
    return new Response(size === 0 ? null : streamOf(file, 0, size - 1), { headers: { ...headers, 'content-length': String(size) } });
  }
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  return new Response(streamOf(file, start, end), {
    status: 206,
    headers: { ...headers, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${size}` },
  });
}

function streamOf(file: string, start: number, end: number): ReadableStream<Uint8Array> {
  const chunks = createReadStream(file, { start, end })[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done === true) {
        controller.close();
      } else {
        controller.enqueue(next.value);
      }
    },
    async cancel() {
      await chunks.return?.();
    },
  });
}
