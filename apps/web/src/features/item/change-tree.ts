import type { ChangedFileView, GuideBlockView } from '@devyard/server/api/contract.ts';
import { isTestPath } from '@devyard/server/domain/review-guide.ts';

export type TreeSort = 'path' | 'importance';

export interface Importance {
  test: boolean;
  minor: boolean;
  criticality: number;
  size: number;
}

export interface TreeFile {
  kind: 'file';
  name: string;
  file: ChangedFileView;
  importance: Importance;
}

export interface TreeFolder {
  kind: 'folder';
  name: string;
  children: TreeNode[];
  importance: Importance;
}

export type TreeNode = TreeFile | TreeFolder;

const SUPPORTING_FILE =
  /\.(md|mdx|txt|rst|adoc|lock|snap|svg|png|jpe?g|gif|ico)$|(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|go\.sum|CHANGELOG[^/]*|LICENSE)$|(^|\/)(i18n|locales?|translations?)\//;

function blockImportance(block: GuideBlockView): number {
  return block.section === 'main' ? block.criticality : Math.min(block.criticality, 1);
}

export function fileImportance(file: ChangedFileView, blocks: GuideBlockView[]): Importance {
  const size = file.added + file.removed;
  if (blocks.length === 0) {
    return { test: isTestPath(file.path), minor: SUPPORTING_FILE.test(file.path), criticality: 0, size };
  }
  return {
    test: blocks.every((block) => block.section === 'tests'),
    minor: blocks.every((block) => block.section === 'minor'),
    criticality: Math.max(...blocks.map(blockImportance)),
    size,
  };
}

function folderImportance(children: TreeNode[]): Importance {
  return {
    test: children.every((child) => child.importance.test),
    minor: children.every((child) => child.importance.minor || child.importance.test),
    criticality: Math.max(0, ...children.map((child) => child.importance.criticality)),
    size: children.reduce((total, child) => total + child.importance.size, 0),
  };
}

function byImportance(first: TreeNode, second: TreeNode): number {
  const a = first.importance;
  const b = second.importance;
  return (
    Number(a.test) - Number(b.test) ||
    Number(a.minor) - Number(b.minor) ||
    b.criticality - a.criticality ||
    b.size - a.size ||
    first.name.localeCompare(second.name)
  );
}

function byPath(first: TreeNode, second: TreeNode): number {
  return Number(first.kind === 'file') - Number(second.kind === 'file') || first.name.localeCompare(second.name);
}

interface Draft {
  folders: Map<string, Draft>;
  files: TreeFile[];
}

function finished(name: string, draft: Draft, sort: TreeSort): TreeFolder {
  const children: TreeNode[] = [...[...draft.folders.entries()].map(([child, inner]) => finished(child, inner, sort)), ...draft.files];
  children.sort(sort === 'importance' ? byImportance : byPath);
  return { kind: 'folder', name, children, importance: folderImportance(children) };
}

export function changeTree(files: ChangedFileView[], blocksOf: (path: string) => GuideBlockView[], sort: TreeSort): TreeFolder {
  const root: Draft = { folders: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split('/');
    const name = parts.pop() ?? file.path;
    let folder = root;
    for (const part of parts) {
      const next = folder.folders.get(part) ?? { folders: new Map(), files: [] };
      folder.folders.set(part, next);
      folder = next;
    }
    folder.files.push({ kind: 'file', name, file, importance: fileImportance(file, blocksOf(file.path)) });
  }
  return finished('', root, sort);
}

function soleFolder(folder: TreeFolder): TreeFolder | undefined {
  const [only, ...rest] = folder.children;
  return only?.kind === 'folder' && rest.length === 0 ? only : undefined;
}

export function collapsedFolder(folder: TreeFolder): { label: string; folder: TreeFolder } {
  let label = folder.name;
  let current = folder;
  for (let next = soleFolder(current); next; next = soleFolder(current)) {
    current = next;
    label = `${label}/${current.name}`;
  }
  return { label, folder: current };
}

export function fileOrder(folder: TreeFolder): ChangedFileView[] {
  return folder.children.flatMap((child) => (child.kind === 'file' ? [child.file] : fileOrder(child)));
}
