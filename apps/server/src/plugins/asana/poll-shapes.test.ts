import { describe, expect, it } from 'vite-plus/test';
import type { Source, Watch } from '../../domain/work.ts';
import { createAsanaSourceAdapter } from './adapter.ts';
import { recordedAnswersOf, recordedAsana } from './fixtures/recorded-asana.ts';

const API_URL = 'https://asana.example.com/api/1.0';

function sourceWith(config: Record<string, unknown>): Source {
  return {
    id: 'acme-asana',
    teamId: 'acme-web',
    kind: 'asana',
    name: 'Asana',
    config: { apiUrl: API_URL, ...config },
    updates: {},
    writeBack: { title: true, description: false },
  };
}

const watch: Watch = {
  id: 'acme-asana-all',
  teamId: 'acme-web',
  sourceId: 'acme-asana',
  name: 'All',
  filter: {},
  workflow: 'delivery',
  autoAccept: false,
  enabled: true,
  pollMinutes: 15,
  lastPolledAt: null,
};

describe('asana board shapes', () => {
  it('a flat board turns the tasks of its sections into issues, with the section as the status and open subtasks under them', async () => {
    // given
    const adapter = createAsanaSourceAdapter('test-token', recordedAsana(recordedAnswersOf('./board.json')));
    const source = sourceWith({ project: 'p2', sections: ['To do', 'Doing'] });

    // when
    const issues = await adapter.poll(source, watch);

    // then
    expect(
      issues.map(({ externalId, title, parentId, group, owner, sourceStatus }) => ({ externalId, title, parentId, group, owner, sourceStatus })),
    ).toEqual([
      { externalId: 'b1', title: 'Fix the login timeout', parentId: undefined, group: undefined, owner: 'none', sourceStatus: 'To do' },
      { externalId: 'b2', title: 'Export to CSV', parentId: undefined, group: undefined, owner: 'you', sourceStatus: 'Doing' },
      { externalId: 'b21', title: 'Escape commas', parentId: 'b2', group: undefined, owner: 'other', sourceStatus: 'Doing' },
    ]);
    expect(adapter.lanes(source)).toEqual({ order: ['To do', 'Doing'], open: ['To do', 'Doing'], hidden: [] });
  });

  it('a flat board can show each section as a lane', async () => {
    // given
    const adapter = createAsanaSourceAdapter('test-token', recordedAsana(recordedAnswersOf('./board.json')));
    const source = sourceWith({ project: 'p2', sections: ['To do', 'Doing'], groupBy: 'section', openSections: ['Doing'] });

    // when
    const issues = await adapter.poll(source, watch);

    // then
    expect(issues.map(({ externalId, group }) => ({ externalId, lane: group?.title, open: group?.open, rank: group?.rank }))).toEqual([
      { externalId: 'b1', lane: 'To do', open: false, rank: 0 },
      { externalId: 'b2', lane: 'Doing', open: true, rank: 1 },
      { externalId: 'b21', lane: 'Doing', open: true, rank: 1 },
    ]);
  });

  it('my tasks turns the open tasks of the token owner into issues, grouped by the first project of the task or of its parent', async () => {
    // given
    const adapter = createAsanaSourceAdapter('test-token', recordedAsana(recordedAnswersOf('./my-tasks.json')));
    const source = sourceWith({ myTasks: { workspace: 'w1' }, groupBy: 'project', depth: 0, statusField: 'Status', keyPattern: '^(ACME-\\d+)' });

    // when
    const issues = await adapter.poll(source, watch);

    // then
    expect(issues.map(({ externalId, key, title, group, sourceStatus }) => ({ externalId, key, title, group, sourceStatus }))).toEqual([
      {
        externalId: 'm1',
        key: 'ACME-31',
        title: 'Rotate the API keys',
        group: { key: 'p7', title: 'Platform', url: 'https://app.asana.com/1/1/project/p7', open: true, rank: 0 },
        sourceStatus: 'In Progress',
      },
      { externalId: 'm2', key: undefined, title: 'Answer the vendor', group: undefined, sourceStatus: 'Later' },
      {
        externalId: 'm3',
        key: 'ACME-32',
        title: 'Check the key rotation in staging',
        group: { key: 'p7', title: 'Platform', url: 'https://app.asana.com/1/1/project/p7', open: true, rank: 0 },
        sourceStatus: 'Today',
      },
    ]);
  });
});
