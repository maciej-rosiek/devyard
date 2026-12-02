import type { Migration } from 'kysely/migration';

export const eventMarks: Migration = {
  async up(db) {
    await db.schema
      .createTable('event_marks')
      .addColumn('listener', 'text', (column) => column.notNull())
      .addColumn('event_id', 'integer', (column) => column.notNull())
      .addPrimaryKeyConstraint('event_marks_one_per_listener', ['listener', 'event_id'])
      .execute();
    await db
      .insertInto('event_marks')
      .columns(['listener', 'event_id'])
      .expression(
        db
          .selectFrom('event_cursors')
          .innerJoin('events', (join) => join.onRef('events.id', '<=', 'event_cursors.last_event_id'))
          .select(['event_cursors.listener', 'events.id']),
      )
      .execute();
    await db.schema.dropTable('event_cursors').execute();
    await db.schema.createIndex('events_created_at').on('events').column('created_at').execute();
    await db.schema.alterTable('items').addColumn('source_written_status', 'text').execute();
  },
};

export const inboxReads: Migration = {
  async up(db) {
    await db.schema.alterTable('inbox_entries').addColumn('source_updated_at', 'text').execute();
    await db.schema.alterTable('inbox_entries').addColumn('read_at', 'text').execute();
  },
};

export const devyardAuthor: Migration = {
  async up(db) {
    await db.updateTable('messages').set({ author: 'devyard' }).where('author', '=', 'factory').execute();
  },
};

export const issueHierarchy: Migration = {
  async up(db) {
    await db.schema.alterTable('inbox_entries').addColumn('issue_key', 'text').execute();
    await db.schema.alterTable('inbox_entries').addColumn('parent_external_id', 'text').execute();
    await db.schema.alterTable('inbox_entries').addColumn('issue_group', 'text').execute();
    await db.schema.alterTable('inbox_entries').addColumn('owner', 'text').execute();
    await db.schema
      .alterTable('items')
      .addColumn('group_key', 'text', (column) => column.notNull().defaultTo(''))
      .execute();
  },
};

export const coveredIssues: Migration = {
  async up(db) {
    await db.schema
      .alterTable('items')
      .addColumn('covered_issues', 'text', (column) => column.notNull().defaultTo('[]'))
      .execute();
  },
};

export const sourceReports: Migration = {
  async up(db) {
    await db.schema.alterTable('items').addColumn('source_reports', 'text').execute();
  },
};

export const takenOverPullRequests: Migration = {
  async up(db) {
    await db.schema
      .alterTable('items')
      .addColumn('take_over', 'text', (column) =>
        column.notNull().defaultTo(JSON.stringify({ checked: false, rootRepository: '', pullRequests: [], sharesSourceOf: null })),
      )
      .execute();
  },
};

export const sourcePositions: Migration = {
  async up(db) {
    await db.schema
      .alterTable('sources')
      .addColumn('position', 'integer', (column) => column.notNull().defaultTo(0))
      .execute();
  },
};

export const triggers: Migration = {
  async up(db) {
    await db.schema
      .createTable('triggers')
      .addColumn('id', 'text', (column) => column.primaryKey())
      .addColumn('team_id', 'text', (column) => column.notNull().references('teams.id').onDelete('cascade'))
      .addColumn('kind', 'text', (column) => column.notNull())
      .addColumn('name', 'text', (column) => column.notNull())
      .addColumn('workflow', 'text', (column) => column.notNull())
      .addColumn('enabled', 'integer', (column) => column.notNull())
      .addColumn('config', 'text', (column) => column.notNull())
      .addColumn('state', 'text', (column) => column.notNull())
      .execute();
  },
};
