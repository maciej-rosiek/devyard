import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import type { Dialect } from '../database.ts';
import { migrations } from './index.ts';

const LEDGER = new URL('ledger.json', import.meta.url);
const DIALECTS: Dialect[] = ['sqlite', 'postgres'];

function canonicalSourceOf(up: unknown): string {
  return String(up)
    .replaceAll('"', "'")
    .replace(/\s+/g, '')
    .replace(/,(?=[\])}])/g, '')
    .replace(/(?<=\});/g, '');
}

function hashesOf(dialect: Dialect): [string, string][] {
  return Object.entries(migrations(dialect)).map(([name, migration]) => [
    name,
    createHash('sha256').update(canonicalSourceOf(migration.up)).digest('hex'),
  ]);
}

describe('the migration ledger', () => {
  it('keeps every merged migration as it was, by the sha256 of the source of its up function, and lists every new one after them', () => {
    // given
    const ledger = Object.entries(z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(LEDGER, 'utf8'))));

    // when
    const problems = DIALECTS.flatMap((dialect) => {
      const current = hashesOf(dialect);
      const changed = ledger.flatMap(([name, hash], index) => {
        const [currentName, currentHash] = current[index] ?? [];
        if (currentName !== name) {
          return [
            `migration ${index + 1} is "${currentName}", the ledger has "${name}": never remove or rename a merged migration, add a new one at the end`,
          ];
        }
        return currentHash === hash ? [] : [`"${name}" changed: a merged migration never changes, add a new migration that alters the schema`];
      });
      const added = current
        .slice(ledger.length)
        .map(([name, hash]) => `"${name}" is not in src/store/migrations/ledger.json: add the entry "${name}": "${hash}"`);
      return [...changed, ...added];
    });

    // then
    const unique = [...new Set(problems)];
    expect(unique, unique.join('\n')).toEqual([]);
  });
});
