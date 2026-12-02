import { constants, copyFileSync, lstatSync, mkdirSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import type { Repository } from '../../domain/tenancy.ts';

function isInside(dir: string, path: string): boolean {
  const fromDir = relative(dir, path);
  return fromDir !== '' && !fromDir.startsWith('..') && !isAbsolute(fromDir);
}

export function copyIgnoredFiles({ copyFiles, copyFrom }: Pick<Repository, 'copyFiles' | 'copyFrom'>, checkout: string): void {
  for (const file of copyFrom === '' ? [] : copyFiles) {
    const from = join(copyFrom, file);
    const to = join(checkout, file);
    const copyable = isInside(copyFrom, from) && isInside(checkout, to) && statSync(from, { throwIfNoEntry: false })?.isFile() === true;
    if (copyable && lstatSync(to, { throwIfNoEntry: false }) === undefined) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to, constants.COPYFILE_EXCL);
    }
  }
}
