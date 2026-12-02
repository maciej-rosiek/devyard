import { createHash } from 'node:crypto';
import type { CheckoutPatch, PatchedFile } from '../domain/review-guide.ts';

export interface PatchHunk {
  id: string;
  header: string;
  lines: string[];
  hash: string;
}

export interface GuidedFile extends PatchedFile {
  id: string;
  repository: string;
  hunks: PatchHunk[];
}

const FILE_START = 'diff --git ';
const HUNK_START = '@@';
const HASH_LENGTH = 16;

function sectionsOf(patch: string): string[][] {
  const sections: string[][] = [];
  for (const line of patch.split('\n')) {
    if (line.startsWith(FILE_START)) {
      sections.push([line]);
    } else {
      sections.at(-1)?.push(line);
    }
  }
  return sections;
}

function pathOfSection(section: string[]): string {
  const added = section.find((line) => line.startsWith('+++ '));
  if (added && added !== '+++ /dev/null') {
    return added.slice('+++ b/'.length);
  }
  const removed = section.find((line) => line.startsWith('--- '));
  if (removed && removed !== '--- /dev/null') {
    return removed.slice('--- a/'.length);
  }
  const [, path = ''] = /^diff --git a\/.* b\/(.*)$/.exec(section[0] ?? '') ?? [];
  return path;
}

function hunkTextsOf(section: string[]): { header: string; lines: string[] }[] {
  const hunks: { header: string; lines: string[] }[] = [];
  for (const line of section) {
    if (line.startsWith(HUNK_START)) {
      hunks.push({ header: line, lines: [] });
    } else {
      hunks.at(-1)?.lines.push(line);
    }
  }
  if (hunks.length > 0) {
    return hunks;
  }
  return [{ header: section.some((line) => line.startsWith('Binary files ')) ? 'Binary file' : 'No text change', lines: [] }];
}

function hashOf(parts: string[]): string {
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, HASH_LENGTH);
}

function hunksOf(repository: string, path: string, fileId: string, texts: { header: string; lines: string[] }[]): PatchHunk[] {
  const seen = new Map<string, number>();
  return texts.map(({ header, lines }, index) => {
    const changed = lines.filter((line) => line.startsWith('+') || line.startsWith('-'));
    const content = hashOf([repository, path, ...(changed.length > 0 ? changed : [header])]);
    const occurrence = (seen.get(content) ?? 0) + 1;
    seen.set(content, occurrence);
    return { id: `${fileId}-H${index + 1}`, header, lines, hash: occurrence === 1 ? content : `${content}-${occurrence}` };
  });
}

export function guidedFilesOf(checkouts: CheckoutPatch[]): GuidedFile[] {
  let fileNumber = 0;
  return checkouts.flatMap((checkout) => {
    const sectionOfPath = new Map(sectionsOf(checkout.patch).map((section) => [pathOfSection(section), section]));
    return checkout.files.map((file) => {
      fileNumber += 1;
      const id = `F${fileNumber}`;
      const texts = hunkTextsOf(sectionOfPath.get(file.path) ?? []);
      return { ...file, id, repository: checkout.repository, hunks: hunksOf(checkout.repository, file.path, id, texts) };
    });
  });
}

export function hunkText(hunk: PatchHunk): string {
  return [hunk.header, ...hunk.lines].join('\n');
}
