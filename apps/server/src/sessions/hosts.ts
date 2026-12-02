import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { SessionEvent } from '../ports/session.ts';

const HOSTS_DIR = 'sessions';

export async function openingFailure(events: AsyncIterator<SessionEvent>): Promise<string | null> {
  const errors: string[] = [];
  for (let next = await events.next(); next.done !== true; next = await events.next()) {
    if (next.value.type === 'opened') {
      return null;
    }
    if (next.value.type === 'error') {
      errors.push(next.value.message);
    }
  }
  return errors.length === 0 ? 'the agent session ended before it opened' : errors.join('; ');
}

export function nextHostDir(dir: string): string {
  const hostsDir = join(dir, HOSTS_DIR);
  const taken = existsSync(hostsDir) ? readdirSync(hostsDir).length : 0;
  const hostDir = join(hostsDir, String(taken + 1).padStart(3, '0'));
  mkdirSync(hostDir, { recursive: true });
  return hostDir;
}
