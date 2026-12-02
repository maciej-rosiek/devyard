import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { z } from 'zod';
import { DEFAULT_WRITE_BACK } from '../domain/work.ts';
import type { Source, Watch } from '../domain/work.ts';

const watchSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  workflow: z.string().min(1),
  filter: z.record(z.string(), z.unknown()).default({}),
  autoAccept: z.boolean().default(false),
  enabled: z.boolean().default(true),
  pollMinutes: z.number().int().positive().default(15),
});

const sourceUpdateSeedSchema = z
  .object({
    status: z.string().trim().default(''),
    assignee: z.string().trim().default(''),
    ask: z.boolean().default(true),
  })
  .refine((update) => update.status !== '' || update.assignee !== '', 'an update sets a status, an assignee or both');

export const sourcesSeedSchema = z.object({
  sources: z.array(
    z.object({
      id: z.string().min(1),
      kind: z.string().min(1),
      name: z.string().min(1),
      config: z.record(z.string(), z.unknown()).default({}),
      updates: z.record(z.string().min(1), sourceUpdateSeedSchema).default({}),
      writeBack: z.object({ title: z.boolean().default(true), description: z.boolean().default(false) }).default(DEFAULT_WRITE_BACK),
      watches: z.array(watchSeedSchema).default([]),
    }),
  ),
});

interface SourcesSeed {
  sources: Source[];
  watches: Watch[];
}

export function readSourcesSeed(file: string, teamId: string): SourcesSeed {
  const parsed = sourcesSeedSchema.safeParse(parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${file}: ${parsed.error.message}`);
  }
  const seeded = parsed.data.sources;
  return {
    sources: seeded.map(({ id, kind, name, config, updates, writeBack }) => ({
      id: `${teamId}-${id}`,
      teamId,
      kind,
      name,
      config,
      updates,
      writeBack,
    })),
    watches: seeded.flatMap((source) =>
      source.watches.map((watch) => ({ ...watch, id: `${teamId}-${watch.id}`, teamId, sourceId: `${teamId}-${source.id}`, lastPolledAt: null })),
    ),
  };
}
