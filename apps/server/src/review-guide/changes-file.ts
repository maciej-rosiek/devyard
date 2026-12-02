import type { CheckoutPatch } from '../domain/review-guide.ts';
import type { GuidedFile, PatchHunk } from './patch.ts';

const MAX_HUNK_LINES = 400;
const FENCE = '````';

const STATUS_NAMES: Record<string, string> = { A: 'added', '?': 'added', D: 'deleted', M: 'modified', T: 'type changed' };

function hunkSection(hunk: PatchHunk): string {
  const shown = hunk.lines.slice(0, MAX_HUNK_LINES);
  const cut = hunk.lines.length - shown.length;
  const body = shown.length === 0 ? '' : [`${FENCE}diff`, ...shown, ...(cut > 0 ? [`... ${cut} more lines`] : []), FENCE].join('\n');
  return [`#### ${hunk.id} ${hunk.header}`, body].filter((part) => part !== '').join('\n\n');
}

function fileSection(file: GuidedFile): string {
  const heading = `### ${file.id} ${file.path} (${STATUS_NAMES[file.status] ?? file.status}, +${file.added} -${file.removed})`;
  return [heading, ...file.hunks.map(hunkSection)].join('\n\n');
}

export function changesFileText(title: string, checkouts: CheckoutPatch[], files: GuidedFile[]): string {
  const sections = checkouts.map((checkout) => {
    const own = files.filter((file) => file.repository === checkout.repository);
    return [`## ${checkout.repository} (against ${checkout.base})`, ...own.map(fileSection)].join('\n\n');
  });
  return [`# The changes of ${title}`, ...sections].join('\n\n') + '\n';
}
