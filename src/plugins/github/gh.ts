import type { z } from 'zod';
import { run } from '../../shared/command.ts';

export type RunGh = (args: string[]) => Promise<string>;

export const runGh: RunGh = (args) => run('gh', args);

export async function ghJson<T>(gh: RunGh, schema: z.ZodType<T>, args: string[]): Promise<T> {
  const parsed = schema.safeParse(JSON.parse(await gh(args)));
  if (!parsed.success) {
    throw new Error(`gh ${args.slice(0, 2).join(' ')} gave an unexpected answer: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function isMissingIssue(error: unknown): boolean {
  return error instanceof Error && /could not resolve to an issue|not found/i.test(error.message);
}
