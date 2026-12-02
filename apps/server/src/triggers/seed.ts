import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import type { SeededTrigger } from '../domain/triggers.ts';
import { configErrorOf, triggersSeedSchema } from './schemas.ts';

const KINDS_THAT_CREATE_ITEMS = new Set(['schedule', 'webhook']);

export function readTriggersSeed(file: string, teamId: string): SeededTrigger[] {
  const parsed = triggersSeedSchema.safeParse(parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${file}: ${parsed.error.message}`);
  }
  return parsed.data.triggers.map(({ id, name, kind, workflow, enabled, ...config }) => {
    const problem = configErrorOf(kind, config);
    if (problem !== undefined) {
      throw new Error(`${file}: the trigger ${id}: ${problem}`);
    }
    if (KINDS_THAT_CREATE_ITEMS.has(kind) && workflow === '') {
      throw new Error(`${file}: the trigger ${id} creates items, so it needs a workflow`);
    }
    return { id: `${teamId}-${id}`, teamId, kind, name, workflow, enabled, config };
  });
}
