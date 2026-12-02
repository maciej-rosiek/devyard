import { cpSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { existingFileInside } from '../shared/files.ts';

export const MOCKS_PREFIX = 'mocks/';
const DESIGN_MOCKS_DIR = join('.scratch', 'design-mocks');
const KEPT_MOCKS_DIR = '_mocks';
const BOARD_FILE = 'index.html';

export interface MockBoard {
  path: string;
  name: string;
}

export interface MockPlace {
  worktreeDir: string;
  itemId: string;
}

export function designMocksDir(runsDir: string, { worktreeDir, itemId }: MockPlace): string {
  return worktreeDir === '' ? join(runsDir, KEPT_MOCKS_DIR, itemId) : join(worktreeDir, DESIGN_MOCKS_DIR);
}

export function keepDesignMocks(runsDir: string, place: MockPlace): void {
  const from = designMocksDir(runsDir, place);
  if (place.worktreeDir !== '' && existsSync(from)) {
    cpSync(from, designMocksDir(runsDir, { ...place, worktreeDir: '' }), { recursive: true });
  }
}

export function designMockBoards(dir: string): MockBoard[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === BOARD_FILE)
    .map((entry) => {
      const file = join(entry.parentPath, entry.name);
      const folder = relative(dir, entry.parentPath).split(sep).join('/');
      return { path: `${MOCKS_PREFIX}${folder}/${BOARD_FILE}`, name: folder, changedAt: statSync(file).mtimeMs };
    })
    .sort((first, second) => second.changedAt - first.changedAt)
    .map(({ path, name }) => ({ path, name }));
}

export function designMockFile(dir: string, path: string): string | undefined {
  return path.startsWith(MOCKS_PREFIX) ? existingFileInside(dir, path.slice(MOCKS_PREFIX.length)) : undefined;
}
