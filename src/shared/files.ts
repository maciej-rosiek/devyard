import { existsSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';

export function existingFileInside(dir: string, relativePath: string): string | undefined {
  const file = resolve(dir, relativePath);
  if (!existsSync(dir) || !existsSync(file)) {
    return undefined;
  }
  const realFile = realpathSync(file);
  const inside = realFile.startsWith(realpathSync(dir) + sep);
  return inside && statSync(realFile).isFile() ? realFile : undefined;
}
