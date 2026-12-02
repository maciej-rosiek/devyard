import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { Dialect } from '../database.ts';

export const runScores: Migration = {
  async up(db) {
    await db.schema
      .alterTable('steps')
      .addColumn('prompt_file', 'text', (column) => column.notNull().defaultTo(''))
      .execute();
    await db.schema
      .alterTable('steps')
      .addColumn('prompt_hash', 'text', (column) => column.notNull().defaultTo(''))
      .execute();
    await db.schema
      .createTable('scores')
      .addColumn('id', 'text', (column) => column.primaryKey())
      .addColumn('step_id', 'text', (column) => column.notNull().references('steps.id').onDelete('cascade'))
      .addColumn('item_id', 'text', (column) => column.notNull().references('items.id').onDelete('cascade'))
      .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
      .addColumn('scorer_id', 'text', (column) => column.notNull())
      .addColumn('prompt_file', 'text', (column) => column.notNull())
      .addColumn('prompt_hash', 'text', (column) => column.notNull())
      .addColumn('phase', 'text', (column) => column.notNull())
      .addColumn('model', 'text', (column) => column.notNull())
      .addColumn('state', 'text', (column) => column.notNull())
      .addColumn('score', 'double precision')
      .addColumn('criteria', 'text', (column) => column.notNull())
      .addColumn('summary', 'text', (column) => column.notNull())
      .addColumn('prompt_issues', 'text', (column) => column.notNull())
      .addColumn('agent', 'text', (column) => column.notNull())
      .addColumn('scorer_model', 'text', (column) => column.notNull())
      .addColumn('input_tokens', 'bigint')
      .addColumn('output_tokens', 'bigint')
      .addColumn('cost_usd', 'double precision')
      .addColumn('duration_ms', 'bigint')
      .addColumn('error', 'text', (column) => column.notNull())
      .addColumn('dir', 'text', (column) => column.notNull())
      .addColumn('started_at', 'text', (column) => column.notNull())
      .addColumn('ended_at', 'text')
      .addUniqueConstraint('scores_one_per_step_and_scorer', ['step_id', 'scorer_id'])
      .execute();
    await db.schema.createIndex('scores_team').on('scores').column('team_id').execute();
  },
};

export const promptProposals: Migration = {
  async up(db) {
    await db.schema
      .createTable('prompt_proposals')
      .addColumn('id', 'text', (column) => column.primaryKey())
      .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
      .addColumn('prompt_file', 'text', (column) => column.notNull())
      .addColumn('base_hash', 'text', (column) => column.notNull())
      .addColumn('base_content', 'text', (column) => column.notNull())
      .addColumn('new_content', 'text', (column) => column.notNull())
      .addColumn('rationale', 'text', (column) => column.notNull())
      .addColumn('expected_effect', 'text', (column) => column.notNull())
      .addColumn('evidence', 'text', (column) => column.notNull())
      .addColumn('state', 'text', (column) => column.notNull())
      .addColumn('pull_request_url', 'text', (column) => column.notNull())
      .addColumn('note', 'text', (column) => column.notNull())
      .addColumn('created_at', 'text', (column) => column.notNull())
      .addColumn('updated_at', 'text', (column) => column.notNull())
      .execute();
    await db.schema.createIndex('prompt_proposals_team').on('prompt_proposals').column('team_id').execute();
    await db.schema
      .createTable('prompt_tunings')
      .addColumn('team_id', 'text', (column) => column.primaryKey().references('teams.id').onDelete('cascade'))
      .addColumn('last_run_at', 'text', (column) => column.notNull())
      .execute();
  },
};

async function rebuildScoresWithoutUniqueness(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('scores_next')
    .addColumn('id', 'text', (column) => column.primaryKey())
    .addColumn('step_id', 'text', (column) => column.notNull().references('steps.id').onDelete('cascade'))
    .addColumn('item_id', 'text', (column) => column.notNull().references('items.id').onDelete('cascade'))
    .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
    .addColumn('scorer_id', 'text', (column) => column.notNull())
    .addColumn('prompt_file', 'text', (column) => column.notNull())
    .addColumn('prompt_hash', 'text', (column) => column.notNull())
    .addColumn('phase', 'text', (column) => column.notNull())
    .addColumn('model', 'text', (column) => column.notNull())
    .addColumn('state', 'text', (column) => column.notNull())
    .addColumn('score', 'double precision')
    .addColumn('criteria', 'text', (column) => column.notNull())
    .addColumn('summary', 'text', (column) => column.notNull())
    .addColumn('prompt_issues', 'text', (column) => column.notNull())
    .addColumn('agent', 'text', (column) => column.notNull())
    .addColumn('scorer_model', 'text', (column) => column.notNull())
    .addColumn('input_tokens', 'bigint')
    .addColumn('output_tokens', 'bigint')
    .addColumn('cost_usd', 'double precision')
    .addColumn('duration_ms', 'bigint')
    .addColumn('error', 'text', (column) => column.notNull())
    .addColumn('dir', 'text', (column) => column.notNull())
    .addColumn('started_at', 'text', (column) => column.notNull())
    .addColumn('ended_at', 'text')
    .addColumn('requested_by', 'text')
    .execute();
  await sql`insert into scores_next select *, null from scores`.execute(db);
  await db.schema.dropTable('scores').execute();
  await db.schema.alterTable('scores_next').renameTo('scores').execute();
  await db.schema.createIndex('scores_team').on('scores').column('team_id').execute();
  await db.schema.createIndex('scores_step').on('scores').column('step_id').execute();
}

export function scoreRequests(dialect: Dialect): Migration {
  return {
    async up(db) {
      if (dialect === 'postgres') {
        await db.schema.alterTable('scores').dropConstraint('scores_one_per_step_and_scorer').execute();
        await db.schema.alterTable('scores').addColumn('requested_by', 'text').execute();
        await db.schema.createIndex('scores_step').on('scores').column('step_id').execute();
        return;
      }
      await rebuildScoresWithoutUniqueness(db);
    },
  };
}

export const scoreBatches: Migration = {
  async up(db) {
    await db.schema.alterTable('scores').addColumn('batch_id', 'text').execute();
  },
};

export const attachments: Migration = {
  async up(db) {
    await db.schema
      .createTable('attachments')
      .addColumn('id', 'text', (column) => column.primaryKey())
      .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
      .addColumn('item_id', 'text', (column) => column.references('items.id').onDelete('cascade'))
      .addColumn('message_id', 'text')
      .addColumn('chat', 'text')
      .addColumn('name', 'text', (column) => column.notNull())
      .addColumn('media_type', 'text', (column) => column.notNull())
      .addColumn('size', 'integer', (column) => column.notNull())
      .addColumn('path', 'text', (column) => column.notNull())
      .addColumn('created_by', 'text', (column) => column.notNull())
      .addColumn('created_at', 'text', (column) => column.notNull())
      .execute();
    await db.schema.createIndex('attachments_item').on('attachments').column('item_id').execute();
  },
};
