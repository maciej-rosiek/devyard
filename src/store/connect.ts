import BetterSqlite from 'better-sqlite3';
import { Kysely, PostgresDialect, SqliteDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import type { Database, Dialect } from './database.ts';
import { migrations } from './migrations/index.ts';

const SQLITE_PREFIX = 'sqlite:';

interface Connection {
  db: Kysely<Database>;
  dialect: Dialect;
}

export function connect(url: string): Connection {
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    return { db: new Kysely<Database>({ dialect: new PostgresDialect({ pool: postgresPool(url) }) }), dialect: 'postgres' };
  }
  if (url.startsWith(SQLITE_PREFIX)) {
    return {
      db: new Kysely<Database>({ dialect: new SqliteDialect({ database: sqliteDatabase(url.slice(SQLITE_PREFIX.length)) }) }),
      dialect: 'sqlite',
    };
  }
  throw new Error(`the store url must start with postgres:// or sqlite:, got '${url.split(':')[0]}:'`);
}

export async function migrateToLatest({ db, dialect }: Connection): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations(dialect) } });
  const { error, results } = await migrator.migrateToLatest();
  if (error !== undefined) {
    const failed = results?.find((result) => result.status === 'Error')?.migrationName ?? 'unknown';
    throw new Error(`the store migration ${failed} failed`, { cause: error });
  }
}

function postgresPool(url: string): pg.Pool {
  const types = new pg.TypeOverrides();
  types.setTypeParser(pg.types.builtins.INT8, Number);
  types.setTypeParser(pg.types.builtins.NUMERIC, Number);
  return new pg.Pool({ connectionString: url, types });
}

function sqliteDatabase(path: string): BetterSqlite.Database {
  const database = new BetterSqlite(path);
  database.pragma('foreign_keys = ON');
  if (path !== ':memory:') {
    database.pragma('journal_mode = WAL');
    database.pragma('busy_timeout = 5000');
  }
  return database;
}
