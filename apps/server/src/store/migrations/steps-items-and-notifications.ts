import type { Migration } from 'kysely/migration';

export const agentProcesses: Migration = {
  async up(db) {
    await db.schema.alterTable('steps').addColumn('process', 'text').execute();
  },
};

export const keptWorktrees: Migration = {
  async up(db) {
    await db.schema
      .alterTable('items')
      .addColumn('worktree_kept_because', 'text', (column) => column.notNull().defaultTo(''))
      .execute();
  },
};

export const pullRequestFacts: Migration = {
  async up(db) {
    await db.schema
      .alterTable('items')
      .addColumn('pull_request_facts', 'text', (column) => column.notNull().defaultTo('[]'))
      .execute();
  },
};

export const steers: Migration = {
  async up(db) {
    await db.schema.alterTable('messages').addColumn('steer', 'text').execute();
    await db.schema
      .alterTable('steps')
      .addColumn('session_id', 'text', (column) => column.notNull().defaultTo(''))
      .execute();
    await db.schema
      .alterTable('steps')
      .addColumn('steered_by', 'text', (column) => column.notNull().defaultTo('[]'))
      .execute();
  },
};

export const sourceUpdates: Migration = {
  async up(db) {
    await db.schema
      .alterTable('sources')
      .addColumn('updates', 'text', (column) => column.notNull().defaultTo('{}'))
      .execute();
    await db.schema.alterTable('items').addColumn('pending_source_update', 'text').execute();
  },
};

export const sourceComments: Migration = {
  async up(db) {
    await db.schema
      .alterTable('inbox_entries')
      .addColumn('comments', 'text', (column) => column.notNull().defaultTo('[]'))
      .execute();
    await db.schema
      .alterTable('sources')
      .addColumn('write_back', 'text', (column) => column.notNull().defaultTo('{}'))
      .execute();
  },
};

export const splits: Migration = {
  async up(db) {
    await db.schema.alterTable('items').addColumn('proposed_split', 'text').execute();
    await db.schema.alterTable('items').addColumn('split_into', 'text').execute();
    await db.schema.alterTable('items').addColumn('split_from', 'text').execute();
  },
};

export const notifications: Migration = {
  async up(db) {
    await db.schema
      .createTable('notifications')
      .addColumn('id', 'text', (column) => column.primaryKey())
      .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
      .addColumn('item_id', 'text', (column) => column.notNull().references('items.id').onDelete('cascade'))
      .addColumn('event_id', 'integer', (column) => column.notNull().unique())
      .addColumn('kind', 'text', (column) => column.notNull())
      .addColumn('text', 'text', (column) => column.notNull())
      .addColumn('created_at', 'text', (column) => column.notNull())
      .execute();
    await db.schema.createIndex('notifications_team').on('notifications').columns(['team_id', 'created_at']).execute();
    await db.schema
      .createTable('notification_reads')
      .addColumn('user_id', 'text', (column) => column.notNull())
      .addColumn('notification_id', 'text', (column) => column.notNull().references('notifications.id').onDelete('cascade'))
      .addPrimaryKeyConstraint('notification_reads_one_per_user', ['user_id', 'notification_id'])
      .execute();
  },
};
