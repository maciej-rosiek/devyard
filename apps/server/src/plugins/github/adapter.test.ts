import { describe, expect, it } from 'vite-plus/test';
import { DEFAULT_WRITE_BACK } from '../../domain/work.ts';
import type { Source, Watch } from '../../domain/work.ts';
import { createGithubSourceAdapter } from './adapter.ts';
import type { RunGh } from './gh.ts';

const source: Source = {
  id: 'acme-web-github',
  teamId: 'acme-web',
  kind: 'github',
  name: 'GitHub',
  updates: {},
  writeBack: DEFAULT_WRITE_BACK,
  config: {
    repositories: ['acme/acme-web', 'acme/acme-api'],
    statusLabels: ['ready', 'in progress'],
    label: 'devyard',
    groupBy: 'milestone',
    groupTypes: ['Epic'],
    pullRequestComments: true,
  },
};

const watch: Watch = {
  id: 'acme-web-github-bugs',
  teamId: 'acme-web',
  sourceId: source.id,
  name: 'Bugs of the web app',
  filter: { repositories: ['acme/acme-web'], labels: ['bug'], assignee: '@me', types: ['Bug'], search: 'sort:created-asc' },
  workflow: 'delivery',
  autoAccept: false,
  enabled: true,
  pollMinutes: 15,
  lastPolledAt: null,
};

const epic = {
  number: 10,
  title: 'Roles in the settings',
  url: 'https://github.com/acme/acme-web/issues/10',
  state: 'OPEN',
  repository: { nameWithOwner: 'acme/acme-web' },
  issueType: { name: 'Epic' },
  assignees: { nodes: [{ login: 'grace' }] },
};

const subIssue = {
  number: 11,
  title: 'Show the roles',
  url: 'https://github.com/acme/acme-web/issues/11',
  state: 'OPEN',
  repository: { nameWithOwner: 'acme/acme-web' },
  issueType: { name: 'Bug' },
  assignees: { nodes: [] },
};

function searchedIssue(fields: Record<string, unknown>) {
  return {
    state: 'OPEN',
    labels: { nodes: [{ name: 'bug' }] },
    assignees: { nodes: [{ login: 'ada' }] },
    author: { login: 'grace' },
    createdAt: '2026-11-02T10:30:00Z',
    updatedAt: '2026-11-09T09:46:36Z',
    milestone: { number: 3, title: 'Settings' },
    issueType: { name: 'Bug' },
    parent: null,
    ...fields,
  };
}

const searchAnswer = {
  data: {
    search: {
      nodes: [
        searchedIssue({ ...epic, parent: null }),
        searchedIssue({
          ...subIssue,
          labels: { nodes: [{ name: 'bug' }, { name: 'ready' }] },
          assignees: { nodes: [{ login: 'ada' }] },
          parent: epic,
        }),
        searchedIssue({
          number: 12,
          title: 'The role list of the settings page is empty',
          url: 'https://github.com/acme/acme-web/issues/12',
          assignees: { nodes: [] },
          parent: { ...subIssue, parent: epic },
        }),
      ],
      pageInfo: { hasNextPage: false, endCursor: null },
    },
  },
};

const issueAnswer = {
  data: {
    repository: {
      issue: {
        ...searchedIssue({ ...subIssue, parent: epic }),
        body: 'The list shows no roles.',
        comments: {
          nodes: [
            {
              author: { login: 'grace' },
              body: 'It happens for admins only.',
              createdAt: '2026-11-03T08:00:00Z',
              url: 'https://github.com/acme/acme-web/issues/11#issuecomment-1',
            },
            { author: null, body: 'Same here.', createdAt: '2026-11-04T08:00:00Z', url: 'https://github.com/acme/acme-web/issues/11#issuecomment-2' },
          ],
        },
      },
    },
  },
};

function recordedGh(answers: Record<string, unknown>, calls: string[][]): RunGh {
  return async (args) => {
    calls.push(args);
    const variable = args.find((arg) => arg.startsWith('searchQuery=') || arg.startsWith('number='))?.split('=')[0];
    const answer = answers[[...args.slice(0, 2), ...(variable === undefined ? [] : [variable])].join(' ')];
    return answer === undefined ? '' : JSON.stringify(answer);
  };
}

function variableOf(args: string[] | undefined, name: string): string | undefined {
  return args?.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
}

describe('github source adapter', () => {
  it('a poll searches the open issues of the watch, makes each epic a lane and nests the sub-issues under their parents', async () => {
    // given
    const calls: string[][] = [];
    const adapter = createGithubSourceAdapter(recordedGh({ 'api user': { login: 'ada' }, 'api graphql searchQuery': searchAnswer }, calls));

    // when
    const issues = await adapter.poll(source, watch);

    // then
    expect(variableOf(calls[1], 'searchQuery')).toBe('repo:acme/acme-web is:issue is:open label:"bug" assignee:@me type:"Bug" sort:created-asc');
    const lane = {
      key: 'acme/acme-web#10',
      title: 'Roles in the settings',
      url: 'https://github.com/acme/acme-web/issues/10',
      open: true,
      rank: 10,
      owner: 'other',
    };
    expect(issues).toEqual([
      {
        externalId: 'acme/acme-web#11',
        key: 'ACME_WEB-11',
        url: 'https://github.com/acme/acme-web/issues/11',
        title: 'Show the roles',
        body: '',
        sourceStatus: 'ready',
        sourceUpdatedAt: '2026-11-09T09:46:36Z',
        owner: 'you',
        group: lane,
        properties: {
          repository: 'acme/acme-web',
          type: 'Bug',
          assignee: 'ada',
          labels: ['bug'],
          milestone: 'Settings',
          createdBy: 'grace',
          createdAt: '2026-11-02T10:30:00Z',
          assignedToViewer: true,
        },
      },
      expect.objectContaining({ externalId: 'acme/acme-web#12', key: 'ACME_WEB-12', parentId: 'acme/acme-web#11', group: lane, owner: 'none' }),
    ]);
  });

  it('a read returns the body of the issue and its comments, oldest first', async () => {
    // given
    const calls: string[][] = [];
    const adapter = createGithubSourceAdapter(recordedGh({ 'api user': { login: 'ada' }, 'api graphql number': issueAnswer }, calls));

    // when
    const issue = await adapter.get(source, 'acme/acme-web#11');

    // then
    expect(calls[0]).toEqual(expect.arrayContaining(['-f', 'owner=acme', '-f', 'name=acme-web', '-F', 'number=11']));
    expect(issue).toMatchObject({
      externalId: 'acme/acme-web#11',
      body: 'The list shows no roles.',
      group: { key: 'acme/acme-web#10' },
      comments: [
        {
          author: 'grace',
          body: 'It happens for admins only.',
          createdAt: '2026-11-03T08:00:00Z',
          url: 'https://github.com/acme/acme-web/issues/11#issuecomment-1',
        },
        { author: '', body: 'Same here.', createdAt: '2026-11-04T08:00:00Z', url: 'https://github.com/acme/acme-web/issues/11#issuecomment-2' },
      ],
    });
  });

  it('a write moves the status label, marks the issue, assigns it to the gh user alone, reopens it and comments each new pull request once', async () => {
    // given
    const calls: string[][] = [];
    const target = {
      state: 'CLOSED',
      title: 'The role list of the settings page is empty',
      body: 'The list shows no roles.',
      labels: [{ name: 'bug' }, { name: 'Ready' }],
      assignees: [{ login: 'grace' }],
      comments: [{ body: 'Pull request: https://github.com/acme/acme-web/pull/40' }],
    };
    const adapter = createGithubSourceAdapter(recordedGh({ 'issue view': target, 'api user': { login: 'ada' } }, calls));
    const pullRequests = [
      { url: 'https://github.com/acme/acme-web/pull/40', title: 'Fill the role list', comment: '' },
      { url: 'https://github.com/acme/acme-api/pull/41', title: 'Return the roles', comment: '' },
    ];

    // when
    await adapter.apply(source, 'acme/acme-web#12', { status: 'In progress', assignee: 'me', pullRequests });

    // then
    expect(calls[0]).toContain('state,title,body,labels,assignees,comments');
    expect(calls.filter(([command, action]) => command === 'issue' && action !== 'view')).toEqual([
      [
        'issue',
        'edit',
        '12',
        '--repo',
        'acme/acme-web',
        '--add-label',
        'in progress',
        '--add-label',
        'devyard',
        '--remove-label',
        'Ready',
        '--add-assignee',
        'ada',
        '--remove-assignee',
        'grace',
      ],
      ['issue', 'reopen', '12', '--repo', 'acme/acme-web'],
      ['issue', 'comment', '12', '--repo', 'acme/acme-web', '--body', 'Pull request: Return the roles https://github.com/acme/acme-api/pull/41'],
    ]);
  });
});
