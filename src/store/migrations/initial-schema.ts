import type { ColumnDefinitionBuilder } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { Dialect } from '../database.ts';

export function autoIncrementId(dialect: Dialect): (column: ColumnDefinitionBuilder) => ColumnDefinitionBuilder {
  return dialect === 'postgres' ? (column) => column.generatedByDefaultAsIdentity().primaryKey() : (column) => column.autoIncrement().primaryKey();
}

export function initialSchema(dialect: Dialect): Migration {
  return {
    async up(db) {
      await db.schema
        .createTable('organizations')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('slug', 'text', (column) => column.notNull().unique())
        .addColumn('name', 'text', (column) => column.notNull())
        .execute();

      await db.schema
        .createTable('teams')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('organization_id', 'text', (column) => column.notNull().references('organizations.id').onDelete('cascade'))
        .addColumn('slug', 'text', (column) => column.notNull())
        .addColumn('name', 'text', (column) => column.notNull())
        .addColumn('settings', 'text', (column) => column.notNull())
        .addUniqueConstraint('teams_slug_per_organization', ['organization_id', 'slug'])
        .execute();

      await db.schema
        .createTable('users')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('email', 'text', (column) => column.notNull())
        .addColumn('name', 'text', (column) => column.notNull())
        .execute();

      await db.schema
        .createTable('memberships')
        .addColumn('user_id', 'text', (column) => column.notNull().references('users.id').onDelete('cascade'))
        .addColumn('scope_kind', 'text', (column) => column.notNull())
        .addColumn('scope_id', 'text', (column) => column.notNull())
        .addColumn('role', 'text', (column) => column.notNull())
        .addUniqueConstraint('memberships_one_per_scope', ['user_id', 'scope_kind', 'scope_id'])
        .execute();

      await db.schema
        .createTable('sources')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
        .addColumn('kind', 'text', (column) => column.notNull())
        .addColumn('name', 'text', (column) => column.notNull())
        .addColumn('config', 'text', (column) => column.notNull())
        .execute();

      await db.schema
        .createTable('watches')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
        .addColumn('source_id', 'text', (column) => column.notNull().references('sources.id').onDelete('cascade'))
        .addColumn('name', 'text', (column) => column.notNull())
        .addColumn('filter', 'text', (column) => column.notNull())
        .addColumn('workflow', 'text', (column) => column.notNull())
        .addColumn('auto_accept', 'integer', (column) => column.notNull())
        .addColumn('enabled', 'integer', (column) => column.notNull())
        .addColumn('poll_minutes', 'integer', (column) => column.notNull())
        .addColumn('last_polled_at', 'text')
        .execute();

      await db.schema
        .createTable('items')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('key', 'text', (column) => column.notNull())
        .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
        .addColumn('workflow', 'text', (column) => column.notNull())
        .addColumn('phase', 'text', (column) => column.notNull())
        .addColumn('title', 'text', (column) => column.notNull())
        .addColumn('description', 'text', (column) => column.notNull())
        .addColumn('repositories', 'text', (column) => column.notNull())
        .addColumn('branch', 'text', (column) => column.notNull())
        .addColumn('worktree_dir', 'text', (column) => column.notNull())
        .addColumn('source_id', 'text', (column) => column.references('sources.id').onDelete('set null'))
        .addColumn('source_external_id', 'text')
        .addColumn('source_url', 'text')
        .addColumn('counters', 'text', (column) => column.notNull())
        .addColumn('decisions', 'text', (column) => column.notNull())
        .addColumn('note', 'text', (column) => column.notNull())
        .addColumn('pending_action', 'text')
        .addColumn('last_seen_message_id', 'text', (column) => column.notNull())
        .addColumn('archived', 'text')
        .addColumn('created_by', 'text', (column) => column.notNull())
        .addColumn('created_at', 'text', (column) => column.notNull())
        .addColumn('updated_at', 'text', (column) => column.notNull())
        .addUniqueConstraint('items_key_per_team', ['team_id', 'key'])
        .execute();

      await db.schema
        .createTable('inbox_entries')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
        .addColumn('source_id', 'text', (column) => column.notNull().references('sources.id').onDelete('cascade'))
        .addColumn('watch_id', 'text', (column) => column.references('watches.id').onDelete('set null'))
        .addColumn('external_id', 'text', (column) => column.notNull())
        .addColumn('url', 'text', (column) => column.notNull())
        .addColumn('title', 'text', (column) => column.notNull())
        .addColumn('body', 'text', (column) => column.notNull())
        .addColumn('source_status', 'text', (column) => column.notNull())
        .addColumn('properties', 'text', (column) => column.notNull())
        .addColumn('state', 'text', (column) => column.notNull())
        .addColumn('item_id', 'text', (column) => column.references('items.id').onDelete('set null'))
        .addColumn('seen_at', 'text', (column) => column.notNull())
        .addColumn('updated_at', 'text', (column) => column.notNull())
        .addUniqueConstraint('inbox_entries_one_per_source_ref', ['source_id', 'external_id'])
        .execute();

      await db.schema
        .createTable('messages')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('item_id', 'text', (column) => column.notNull().references('items.id').onDelete('cascade'))
        .addColumn('position', 'integer', (column) => column.notNull())
        .addColumn('author', 'text', (column) => column.notNull())
        .addColumn('user_id', 'text')
        .addColumn('body', 'text', (column) => column.notNull())
        .addColumn('created_at', 'text', (column) => column.notNull())
        .addUniqueConstraint('messages_position_per_item', ['item_id', 'position'])
        .execute();

      await db.schema
        .createTable('steps')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('item_id', 'text', (column) => column.notNull().references('items.id').onDelete('cascade'))
        .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
        .addColumn('name', 'text', (column) => column.notNull())
        .addColumn('phase', 'text', (column) => column.notNull())
        .addColumn('kind', 'text', (column) => column.notNull())
        .addColumn('round', 'integer', (column) => column.notNull())
        .addColumn('agent', 'text', (column) => column.notNull())
        .addColumn('model', 'text', (column) => column.notNull())
        .addColumn('effort', 'text', (column) => column.notNull())
        .addColumn('state', 'text', (column) => column.notNull())
        .addColumn('outcome', 'text', (column) => column.notNull())
        .addColumn('failure', 'text')
        .addColumn('summary', 'text', (column) => column.notNull())
        .addColumn('review_points', 'text', (column) => column.notNull())
        .addColumn('gate', 'text', (column) => column.notNull())
        .addColumn('questions', 'text', (column) => column.notNull())
        .addColumn('message', 'text', (column) => column.notNull())
        .addColumn('dir', 'text', (column) => column.notNull())
        .addColumn('started_at', 'text', (column) => column.notNull())
        .addColumn('ended_at', 'text')
        .addColumn('last_output_at', 'text')
        .execute();

      await db.schema
        .createTable('usage')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('step_id', 'text', (column) => column.notNull().references('steps.id').onDelete('cascade'))
        .addColumn('item_id', 'text', (column) => column.notNull().references('items.id').onDelete('cascade'))
        .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
        .addColumn('user_id', 'text')
        .addColumn('runtime', 'text', (column) => column.notNull())
        .addColumn('model', 'text', (column) => column.notNull())
        .addColumn('input_tokens', 'bigint')
        .addColumn('output_tokens', 'bigint')
        .addColumn('cache_read_tokens', 'bigint')
        .addColumn('cache_write_tokens', 'bigint')
        .addColumn('cost_usd', 'double precision')
        .addColumn('cost_source', 'text', (column) => column.notNull())
        .addColumn('turns', 'integer')
        .addColumn('duration_ms', 'bigint')
        .addColumn('day', 'text', (column) => column.notNull())
        .addColumn('created_at', 'text', (column) => column.notNull())
        .execute();

      await db.schema
        .createTable('events')
        .addColumn('id', 'integer', autoIncrementId(dialect))
        .addColumn('team_id', 'text', (column) => column.notNull())
        .addColumn('type', 'text', (column) => column.notNull())
        .addColumn('payload', 'text', (column) => column.notNull())
        .addColumn('created_at', 'text', (column) => column.notNull())
        .execute();

      await db.schema
        .createTable('event_cursors')
        .addColumn('listener', 'text', (column) => column.primaryKey())
        .addColumn('last_event_id', 'integer', (column) => column.notNull())
        .execute();

      await db.schema.createIndex('items_team').on('items').column('team_id').execute();
      await db.schema.createIndex('steps_item').on('steps').column('item_id').execute();
      await db.schema.createIndex('steps_team_state').on('steps').columns(['team_id', 'state']).execute();
      await db.schema.createIndex('usage_team_day').on('usage').columns(['team_id', 'day']).execute();
      await db.schema.createIndex('usage_step').on('usage').column('step_id').execute();
      await db.schema.createIndex('messages_item').on('messages').column('item_id').execute();
      await db.schema.createIndex('inbox_entries_team_state').on('inbox_entries').columns(['team_id', 'state']).execute();
    },
  };
}
