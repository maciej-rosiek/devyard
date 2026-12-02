import { isAbsolute, join, relative, resolve } from 'node:path';
import type { EnvironmentRequest } from '../ports/runtime.ts';

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function itemDirOf(
  root: string,
  { organizationSlug, teamSlug, itemKey }: Pick<EnvironmentRequest, 'organizationSlug' | 'teamSlug' | 'itemKey'>,
): string {
  return join(root, assertFolderName(organizationSlug, 'organization'), assertFolderName(teamSlug, 'team'), assertFolderName(itemKey, 'item'));
}

export function assertInside(root: string, dir: string): void {
  const fromRoot = relative(resolve(root), resolve(dir));
  if (fromRoot === '' || fromRoot.startsWith('..') || isAbsolute(fromRoot)) {
    throw new Error(`the folder ${dir} is not a folder of an item under ${root}`);
  }
}

export function assertFolderName(name: string, what: string): string {
  if (!SAFE_NAME.test(name)) {
    throw new Error(`the ${what} name '${name}' cannot be a folder name`);
  }
  return name;
}
