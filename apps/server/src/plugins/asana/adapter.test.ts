import { describe, expect, it } from 'vite-plus/test';
import type { Source, Watch } from '../../domain/work.ts';
import { createAsanaSourceAdapter } from './adapter.ts';
import { recordedAnswersOf, recordedAsana } from './fixtures/recorded-asana.ts';
import type { SentRequest } from './fixtures/recorded-asana.ts';

const API_URL = 'https://asana.example.com/api/1.0';

const recordedAnswers = recordedAnswersOf('./project.json');

const source: Source = {
  id: 'acme-web-asana',
  teamId: 'acme-web',
  kind: 'asana',
  name: 'Asana',
  updates: {},
  writeBack: { title: true, description: false },
  config: {
    apiUrl: API_URL,
    project: 'p1',
    groupSections: ['Goals', 'Later'],
    openSections: ['Goals'],
    childName: '\\[[^\\]]+\\]',
    keyPattern: '^(ACME-\\d+(?:-\\d+)*)',
    statusField: 'Status',
    ownerFields: ['Owner'],
    shownFields: ['Estimate'],
    estimateField: 'Estimate',
    pullRequestComments: true,
    pullRequestComment: 'Pull request: {title} {url}',
  },
};

const watch: Watch = {
  id: 'acme-web-asana-goals',
  teamId: 'acme-web',
  sourceId: source.id,
  name: 'My goals',
  filter: { groups: 'mine' },
  workflow: 'delivery',
  autoAccept: false,
  enabled: true,
  pollMinutes: 15,
  lastPolledAt: null,
};

describe('asana source adapter', () => {
  it('a poll turns the open subtasks of my groups into issues with keys, parents and owners', async () => {
    // given
    const adapter = createAsanaSourceAdapter('test-token', recordedAsana(recordedAnswers));

    // when
    const issues = await adapter.poll(source, watch);

    // then
    const checkout = {
      key: 'ACME-10',
      title: 'Checkout redesign',
      url: 'https://app.asana.com/1/1/project/p1/task/g1',
      open: true,
      rank: 0,
      owner: 'you',
    };
    const reports = {
      key: 'ACME-12',
      title: 'Reports',
      url: 'https://app.asana.com/1/1/project/p1/task/g3',
      open: false,
      rank: 10_000,
      owner: 'you',
    };
    expect(
      issues.map(({ externalId, key, title, parentId, group, owner, sourceStatus, properties }) => ({
        externalId,
        key,
        title,
        parentId,
        group,
        owner,
        sourceStatus,
        properties,
      })),
    ).toEqual([
      {
        externalId: 't1',
        key: 'ACME-10-1',
        title: '[web] Cart page',
        parentId: undefined,
        group: checkout,
        owner: 'you',
        sourceStatus: 'In Progress',
        properties: { assignee: 'Ada Example', Estimate: '4' },
      },
      {
        externalId: 't11',
        key: 'ACME-10-1-1',
        title: 'Empty cart message',
        parentId: 't1',
        group: checkout,
        owner: 'none',
        sourceStatus: 'In Progress',
        properties: {},
      },
      {
        externalId: 't4',
        key: undefined,
        title: '[web] Export button',
        parentId: undefined,
        group: reports,
        owner: 'other',
        sourceStatus: 'Open',
        properties: { assignee: 'Grace Example' },
      },
    ]);
  });

  it('apply sets the status and the estimate, and comments each new pull request once', async () => {
    // given
    const sent: SentRequest[] = [];
    const statusField = {
      gid: 'f-status',
      name: 'Status',
      enum_value: { gid: 'o-open', name: 'Open' },
      enum_options: [
        { gid: 'o-open', name: 'Open', enabled: true },
        { gid: 'o-review', name: 'In Review', enabled: true },
      ],
    };
    const answers = {
      '/tasks/t1': {
        data: {
          gid: 't1',
          name: 'ACME-10-1 - [web] Cart page',
          custom_fields: [statusField, { gid: 'f-estimate', name: 'Estimate', number_value: 2 }],
        },
      },
      'GET /tasks/t1/stories': {
        data: [{ gid: 'c1', resource_subtype: 'comment_added', text: 'Pull request: Prices https://example.com/acme/api/pull/7' }],
        next_page: null,
      },
      'PUT /tasks/t1': { data: {} },
      'POST /tasks/t1/stories': { data: {} },
    };
    const adapter = createAsanaSourceAdapter('test-token', recordedAsana(answers, sent));

    // when
    await adapter.apply(source, 't1', {
      status: 'In Review',
      estimateHours: 3,
      pullRequests: [
        { url: 'https://example.com/acme/api/pull/7', title: 'Prices', comment: '' },
        { url: 'https://example.com/acme/web/pull/9', title: 'Cart page', comment: 'The cart shows the prices.' },
      ],
    });

    // then
    expect(sent.filter((request) => request.method !== 'GET')).toEqual([
      { method: 'PUT', path: '/tasks/t1', body: { data: { custom_fields: { 'f-status': 'o-review', 'f-estimate': 3 } } } },
      {
        method: 'POST',
        path: '/tasks/t1/stories',
        body: { data: { html_text: '<body>The cart shows the prices.\n\nhttps://example.com/acme/web/pull/9</body>' } },
      },
    ]);
  });

  it('apply gives the task to the person with the email', async () => {
    // given
    const sent: SentRequest[] = [];
    const answers = {
      '/tasks/t2': { data: { gid: 't2', name: 'ACME-10-2 - [api] Prices', assignee: { gid: 'u2', email: 'grace@example.com' } } },
      'PUT /tasks/t2': { data: {} },
    };
    const adapter = createAsanaSourceAdapter('test-token', recordedAsana(answers, sent));

    // when
    await adapter.apply(source, 't2', { assignee: 'ada@example.com' });

    // then
    expect(sent.filter((request) => request.method !== 'GET')).toEqual([
      { method: 'PUT', path: '/tasks/t2', body: { data: { assignee: 'ada@example.com' } } },
    ]);
  });
});
