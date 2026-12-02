import { isTestPath } from '../domain/review-guide.ts';
import type { GuideBlock, GuideBlockView, GuideSection, ReviewGuideView, StoredGuide } from '../domain/review-guide.ts';
import type { GuidedFile, PatchHunk } from './patch.ts';
import { hunkText } from './patch.ts';

export interface GuideAccess {
  enabled: boolean;
  canGenerate: boolean;
}

interface CurrentHunk {
  file: GuidedFile;
  hunk: PatchHunk;
}

function withoutWhitespace(lines: string[], prefix: string): string {
  return lines
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(1))
    .join('')
    .replace(/\s/g, '');
}

function formattingOnly(hunks: PatchHunk[]): boolean {
  const lines = hunks.flatMap((hunk) => hunk.lines);
  const removed = withoutWhitespace(lines, '-');
  return removed !== '' && removed === withoutWhitespace(lines, '+');
}

function sectionOf(path: string, minor: boolean, hunks: PatchHunk[]): GuideSection {
  if (isTestPath(path)) {
    return 'tests';
  }
  return minor || formattingOnly(hunks) ? 'minor' : 'main';
}

function blockView(block: GuideBlock, file: GuidedFile, hunks: PatchHunk[]): GuideBlockView {
  return {
    id: block.id,
    repository: block.repository,
    path: block.path,
    status: file.status,
    title: block.title,
    description: block.description,
    criticality: block.criticality,
    section: sectionOf(block.path, block.minor, hunks),
    hunks: hunks.map(hunkText),
  };
}

function currentBlocks(guide: StoredGuide, current: Map<string, CurrentHunk>): Map<string, GuideBlockView> {
  const views = new Map<string, GuideBlockView>();
  for (const block of guide.blocks) {
    const found = block.hunks.flatMap((hash) => current.get(hash) ?? []);
    const [first] = found;
    if (first) {
      views.set(
        block.id,
        blockView(
          block,
          first.file,
          found.map(({ hunk }) => hunk),
        ),
      );
    }
  }
  return views;
}

function unguidedBlocks(files: GuidedFile[], guided: Set<string>): GuideBlockView[] {
  return files.flatMap((file) => {
    const hunks = file.hunks.filter((hunk) => !guided.has(hunk.hash));
    if (hunks.length === 0) {
      return [];
    }
    const block: GuideBlock = {
      id: `new-${file.id}`,
      repository: file.repository,
      path: file.path,
      hunks: [],
      title: '',
      description: '',
      criticality: 0,
      minor: false,
    };
    return [blockView(block, file, hunks)];
  });
}

const NAMED_FILES = 3;

function changedFilesText(paths: string[]): string {
  const named = paths.slice(0, NAMED_FILES).map((path) => path.split('/').pop() ?? path);
  const more = paths.length - named.length;
  const list = more > 0 ? `${named.join(', ')} and ${more} more` : named.join(', ');
  return `${paths.length === 1 ? '1 file' : `${paths.length} files`} changed since the guide: ${list}.`;
}

function outdatedReasons(guide: StoredGuide, current: Map<string, CurrentHunk>, unguided: GuideBlockView[]): string[] {
  const lostPaths = guide.blocks.filter((block) => block.hunks.some((hash) => !current.has(hash))).map((block) => block.path);
  const changedPaths = [...new Set([...unguided.map((block) => block.path), ...lostPaths])];
  return changedPaths.length > 0 ? [changedFilesText(changedPaths)] : [];
}

export function guideView(guide: StoredGuide | undefined, running: boolean, files: GuidedFile[], access: GuideAccess): ReviewGuideView {
  const current = new Map(files.flatMap((file) => file.hunks.map((hunk) => [hunk.hash, { file, hunk }] as const)));
  const blocks = guide ? currentBlocks(guide, current) : new Map<string, GuideBlockView>();
  const guided = new Set(guide?.blocks.flatMap((block) => block.hunks) ?? []);
  const inOrder = (guide?.layers ?? []).map((layer) => ({ ...layer, blocks: layer.blocks.flatMap((id) => blocks.get(id) ?? []) }));
  const all = inOrder.flatMap((layer) => layer.blocks);
  const hasBlocks = guide !== undefined && guide.blocks.length > 0;
  const unguided = hasBlocks ? unguidedBlocks(files, guided) : [];
  const state = guide === undefined ? 'none' : guide.state === 'running' && !running ? 'failed' : guide.state;
  return {
    ...access,
    state,
    error: state === 'failed' && guide?.state === 'running' ? 'Devyard stopped while the agent wrote the guide.' : (guide?.error ?? ''),
    agent: guide?.agent ?? '',
    model: guide?.model ?? '',
    costUsd: guide?.costUsd ?? null,
    startedAt: guide?.startedAt ?? null,
    endedAt: guide?.endedAt ?? null,
    outdated: guide && hasBlocks ? outdatedReasons(guide, current, unguided) : [],
    layers: inOrder
      .map((layer) => ({ ...layer, blocks: layer.blocks.filter((block) => block.section === 'main') }))
      .filter((layer) => layer.blocks.length > 0),
    minor: all.filter((block) => block.section === 'minor'),
    tests: all.filter((block) => block.section === 'tests'),
    unguided,
  };
}
