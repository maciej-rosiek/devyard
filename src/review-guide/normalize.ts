import type { GuideBlock, GuideContent, GuideLayer } from '../domain/review-guide.ts';
import type { GuidedFile } from './patch.ts';
import type { GuideAnswer } from './schemas.ts';

const MIN_CRITICALITY = 1;
const MAX_CRITICALITY = 5;
const UNSORTED_LAYER = 'Changes';

interface PlacedHunk {
  file: GuidedFile;
  hash: string;
}

function criticalityOf(value: number): number {
  return Math.min(MAX_CRITICALITY, Math.max(MIN_CRITICALITY, Math.round(value)));
}

function plainBlock(file: GuidedFile, hashes: string[]): GuideBlock {
  return { id: file.id, repository: file.repository, path: file.path, hunks: hashes, title: '', description: '', criticality: 0, minor: false };
}

function describedBlocks(answer: GuideAnswer, files: GuidedFile[]): { blocks: GuideBlock[]; idsOfAnswer: Map<string, string[]> } {
  const hunkOfId = new Map<string, PlacedHunk>(files.flatMap((file) => file.hunks.map((hunk) => [hunk.id, { file, hash: hunk.hash }] as const)));
  const placed = new Set<string>();
  const blocks: GuideBlock[] = [];
  const idsOfAnswer = new Map<string, string[]>();
  for (const answered of answer.blocks) {
    const byFile = new Map<GuidedFile, string[]>();
    for (const hunkId of answered.hunks) {
      const hunk = hunkOfId.get(hunkId.trim());
      if (hunk && !placed.has(hunk.hash)) {
        placed.add(hunk.hash);
        byFile.set(hunk.file, [...(byFile.get(hunk.file) ?? []), hunk.hash]);
      }
    }
    const parts = [...byFile.entries()].map(([file, hunks], index) => ({
      id: byFile.size === 1 ? `B-${answered.id}` : `B-${answered.id}.${index + 1}`,
      repository: file.repository,
      path: file.path,
      hunks,
      title: answered.title.trim(),
      description: answered.description.trim(),
      criticality: criticalityOf(answered.criticality),
      minor: answered.minor,
    }));
    if (!idsOfAnswer.has(answered.id) && parts.length > 0) {
      blocks.push(...parts);
      idsOfAnswer.set(
        answered.id,
        parts.map((part) => part.id),
      );
    }
  }
  return { blocks, idsOfAnswer };
}

function withMissedHunks(blocks: GuideBlock[], files: GuidedFile[]): GuideBlock[] {
  const placed = new Set(blocks.flatMap((block) => block.hunks));
  const result = [...blocks];
  for (const file of files) {
    const missed = file.hunks.filter((hunk) => !placed.has(hunk.hash)).map((hunk) => hunk.hash);
    if (missed.length === 0) {
      continue;
    }
    const lastIndex = result.findLastIndex((block) => block.repository === file.repository && block.path === file.path);
    const last = result[lastIndex];
    if (last) {
      result[lastIndex] = { ...last, hunks: [...last.hunks, ...missed] };
    } else {
      result.push(plainBlock(file, missed));
    }
  }
  return result;
}

function layersOf(answer: GuideAnswer, idsOfAnswer: Map<string, string[]>, blocks: GuideBlock[]): GuideLayer[] {
  const known = new Set(blocks.map((block) => block.id));
  const layered = new Set<string>();
  const layers = answer.layers
    .map((layer) => {
      const ids = layer.blocks.flatMap((id) => idsOfAnswer.get(id.trim()) ?? []).filter((id) => known.has(id) && !layered.has(id));
      ids.forEach((id) => layered.add(id));
      return { title: layer.title.trim(), summary: layer.summary.trim(), blocks: ids };
    })
    .filter((layer) => layer.blocks.length > 0);
  const unplaced = blocks.filter((block) => !layered.has(block.id));
  if (layers.length === 0) {
    const ordered = [...unplaced].sort((first, second) => second.criticality - first.criticality);
    return [{ title: UNSORTED_LAYER, summary: '', blocks: ordered.map((block) => block.id) }];
  }
  const last = layers.at(-1);
  return last ? [...layers.slice(0, -1), { ...last, blocks: [...last.blocks, ...unplaced.map((block) => block.id)] }] : layers;
}

export function guideOf(answer: GuideAnswer, files: GuidedFile[]): GuideContent {
  const { blocks: described, idsOfAnswer } = describedBlocks(answer, files);
  const blocks = withMissedHunks(described, files);
  return { blocks, layers: layersOf(answer, idsOfAnswer, blocks) };
}
