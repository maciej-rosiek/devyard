import type { Kysely } from 'kysely';
import { EMPTY_TRIGGER_STATE } from '../domain/triggers.ts';
import type { Trigger } from '../domain/triggers.ts';
import type { TriggerRepository } from '../ports/store.ts';
import type { Database, TriggerTable } from './database.ts';
import { parseEnum, parseJson, toJson } from './json-columns.ts';

function triggerFromRow(row: TriggerTable): Trigger {
  return {
    id: row.id,
    teamId: row.team_id,
    kind: parseEnum.triggerKind(row.kind),
    name: row.name,
    workflow: row.workflow,
    enabled: row.enabled === 1,
    config: parseJson.properties(row.config, 'triggers.config'),
    state: parseJson.triggerState(row.state),
  };
}

export function triggerRepository(db: Kysely<Database>): TriggerRepository {
  return {
    async upsertTrigger({ id, teamId, kind, name, workflow, enabled, config }) {
      const row = { team_id: teamId, kind, name, workflow, enabled: enabled ? 1 : 0, config: toJson(config) };
      await db
        .insertInto('triggers')
        .values({ id, ...row, state: toJson(EMPTY_TRIGGER_STATE) })
        .onConflict((conflict) => conflict.column('id').doUpdateSet(row))
        .execute();
    },

    async triggers(teamId) {
      const rows = await db.selectFrom('triggers').selectAll().where('team_id', '=', teamId).orderBy('name').execute();
      return rows.map(triggerFromRow);
    },

    async allTriggers() {
      const rows = await db.selectFrom('triggers').selectAll().orderBy('team_id').orderBy('name').execute();
      return rows.map(triggerFromRow);
    },

    async trigger(triggerId) {
      const row = await db.selectFrom('triggers').selectAll().where('id', '=', triggerId).executeTakeFirst();
      return row === undefined ? undefined : triggerFromRow(row);
    },

    async saveTriggerState(triggerId, state) {
      await db
        .updateTable('triggers')
        .set({ state: toJson(state) })
        .where('id', '=', triggerId)
        .execute();
    },
  };
}
