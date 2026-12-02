import type { Kysely, Transaction } from 'kysely';
import type { Lease, LeaseHolder, LeaseRepository } from '../ports/store.ts';
import type { Database } from './database.ts';

function rowOf(name: string, holder: LeaseHolder, ttlMs: number, now: Date) {
  return { name, holder: holder.id, host: holder.host, pid: holder.pid, expires_at: new Date(now.getTime() + ttlMs).toISOString() };
}

async function leaseOf(trx: Transaction<Database>, name: string): Promise<Lease> {
  const row = await trx.selectFrom('leases').selectAll().where('name', '=', name).executeTakeFirstOrThrow();
  return { holder: { id: row.holder, host: row.host, pid: row.pid }, expiresAt: row.expires_at };
}

export function leaseRepository(db: Kysely<Database>): LeaseRepository {
  return {
    acquire(name, holder, ttlMs, now) {
      return db.transaction().execute(async (trx) => {
        await trx
          .insertInto('leases')
          .values(rowOf(name, holder, ttlMs, now))
          .onConflict((conflict) =>
            conflict
              .column('name')
              .doUpdateSet((update) => ({
                holder: update.ref('excluded.holder'),
                host: update.ref('excluded.host'),
                pid: update.ref('excluded.pid'),
                expires_at: update.ref('excluded.expires_at'),
              }))
              .where((where) => where.or([where('leases.holder', '=', holder.id), where('leases.expires_at', '<=', now.toISOString())])),
          )
          .execute();
        return leaseOf(trx, name);
      });
    },

    takeOver(name, from, holder, ttlMs, now) {
      return db.transaction().execute(async (trx) => {
        const { holder: id, host, pid, expires_at } = rowOf(name, holder, ttlMs, now);
        await trx.updateTable('leases').set({ holder: id, host, pid, expires_at }).where('name', '=', name).where('holder', '=', from).execute();
        return leaseOf(trx, name);
      });
    },

    async release(name, holderId) {
      await db.deleteFrom('leases').where('name', '=', name).where('holder', '=', holderId).execute();
    },
  };
}
