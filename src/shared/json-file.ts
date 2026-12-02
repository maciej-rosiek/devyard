import { existsSync, readFileSync } from 'node:fs';
import type { z } from 'zod';

export function readJsonFile<T extends z.ZodType>(file: string, schema: T): z.ZodSafeParseResult<z.output<T>> | undefined {
  if (!existsSync(file)) {
    return undefined;
  }
  return schema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
}
