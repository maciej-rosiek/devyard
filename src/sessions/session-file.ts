import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { readJsonFile } from '../shared/json-file.ts';

const SESSION_FILE = 'session.json';

const turnFilesSchema = z.object({ log: z.string(), answer: z.string() });

export type TurnFiles = z.output<typeof turnFilesSchema>;

function sessionFileSchema<Turn>(turnSchema: z.ZodType<Turn>) {
  return z.object({
    runtime: z.string(),
    profile: z.string(),
    model: z.string(),
    effort: z.string(),
    sessionId: z.string(),
    logFile: z.string(),
    process: z.object({ group: z.number(), host: z.string(), leaderStart: z.string() }).nullable(),
    facts: z.string(),
    pending: z.array(z.object({ key: z.string(), logFrom: z.number(), fresh: z.boolean(), files: turnFilesSchema.nullable(), turn: turnSchema })),
  });
}

export interface PendingTurn<Turn> {
  key: string;
  logFrom: number;
  fresh: boolean;
  files: TurnFiles | null;
  turn: Turn;
}

export interface SessionFile<Turn> {
  runtime: string;
  profile: string;
  model: string;
  effort: string;
  sessionId: string;
  logFile: string;
  process: { group: number; host: string; leaderStart: string } | null;
  facts: string;
  pending: PendingTurn<Turn>[];
}

export function readSessionFile<Turn>(dir: string, turnSchema: z.ZodType<Turn>): SessionFile<Turn> | null {
  const parsed = readJsonFile(join(dir, SESSION_FILE), sessionFileSchema(turnSchema));
  return parsed?.success ? parsed.data : null;
}

export function writeSessionFile<Turn>(dir: string, session: SessionFile<Turn>): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, SESSION_FILE), `${JSON.stringify(session, null, 2)}\n`);
}

export function factsDigest(facts: string): string {
  return createHash('sha256').update(facts).digest('hex');
}
