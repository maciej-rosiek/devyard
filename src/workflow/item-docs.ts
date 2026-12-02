import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { TeamSettings } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import { existingFileInside } from '../shared/files.ts';

const MAX_ITEM_DOC_FILES = 300;

const DECISION_RECORD = /^\d{3}-.*\.md$/;

const DECISIONS_FILE = 'decisions.md';

const DECISION_SECTION_START = /^(?=## \d{3}[:.)\-–\s])/m;

const DECISION_SECTION = /^## \d{3}[:.)\-–\s]/;

export type ItemDocsSettings = Pick<TeamSettings, 'itemDocsDir' | 'itemDocsFolder' | 'itemRecordLine'>;

export type ItemOfDocs = Pick<Item, 'key' | 'groupKey'>;

function folderName({ itemDocsFolder }: ItemDocsSettings, { key, groupKey }: ItemOfDocs): string {
  const usesGroup = itemDocsFolder.includes('{groupKey}');
  return usesGroup && groupKey === '' ? key : itemDocsFolder.replaceAll('{groupKey}', groupKey).replaceAll('{itemKey}', key);
}

export function itemDocFolders(worktreeDir: string, settings: ItemDocsSettings, item: ItemOfDocs): string[] {
  const docsDir = join(worktreeDir, settings.itemDocsDir);
  if (worktreeDir === '' || !existsSync(docsDir)) {
    return [];
  }
  const name = folderName(settings, item);
  return readdirSync(docsDir)
    .filter((folder) => folder === name || folder.startsWith(`${name}-`))
    .map((folder) => join(docsDir, folder))
    .filter((dir) => statSync(dir).isDirectory());
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function namesItem(record: string, { itemRecordLine }: ItemDocsSettings, { key }: ItemOfDocs): boolean {
  if (itemRecordLine === '') {
    return true;
  }
  const line = new RegExp(`^- ${escaped(itemRecordLine)}:\\s*\`?${escaped(key)}\`?\\s*$`, 'm');
  return line.test(record);
}

function isDecisionRecordFile(file: string): boolean {
  return file.split(sep).includes('decisions') && DECISION_RECORD.test(file.split(sep).at(-1) ?? '');
}

function belongsToItem(file: string, settings: ItemDocsSettings, item: ItemOfDocs): boolean {
  return settings.itemRecordLine === '' || !isDecisionRecordFile(file) || namesItem(readFileSync(file, 'utf8'), settings, item);
}

function recordFilesOf(folder: string): string[] {
  const dir = join(folder, 'decisions');
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => DECISION_RECORD.test(name))
        .map((name) => join(dir, name))
    : [];
}

function sectionsOf(folder: string): string[] {
  const file = join(folder, DECISIONS_FILE);
  return existsSync(file)
    ? readFileSync(file, 'utf8')
        .split(DECISION_SECTION_START)
        .filter((section) => DECISION_SECTION.test(section))
    : [];
}

export function decisionRecords(worktreeDir: string, settings: ItemDocsSettings, item: ItemOfDocs): string[] {
  return itemDocFolders(worktreeDir, settings, item)
    .flatMap((folder) => [...recordFilesOf(folder).map((file) => readFileSync(file, 'utf8')), ...sectionsOf(folder)])
    .filter((record) => namesItem(record, settings, item));
}

export function itemDocFiles(worktreeDir: string, settings: ItemDocsSettings, item: ItemOfDocs): string[] {
  return itemDocFolders(worktreeDir, settings, item)
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
        .map((entry) => join(entry.parentPath, entry.name)),
    )
    .filter((file) => belongsToItem(file, settings, item))
    .map((file) => relative(worktreeDir, file).split(sep).join('/'))
    .sort()
    .slice(0, MAX_ITEM_DOC_FILES);
}

export function itemDocFile(worktreeDir: string, settings: ItemDocsSettings, item: ItemOfDocs, path: string): string | undefined {
  const file = worktreeDir === '' ? undefined : existingFileInside(worktreeDir, path);
  return file && itemDocFolders(worktreeDir, settings, item).some((folder) => file.startsWith(folder + sep)) && belongsToItem(file, settings, item)
    ? file
    : undefined;
}
