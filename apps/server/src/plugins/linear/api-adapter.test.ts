import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import type { Source, Watch } from '../../domain/work.ts';
import { createLinearApiSourceAdapter } from './api-adapter.ts';
import { linearGraphql } from './graphql.ts';

const requestBodySchema = z.object({ query: z.string(), variables: z.record(z.string(), z.unknown()) });

const source: Source = {
  id: 'acme-web-linear',
  teamId: 'acme-web',
  kind: 'linear',
  name: 'Linear',
  updates: {},
  writeBack: { title: true, description: false },
  config: { team: 'Acme Web', label: 'devyard' },
};

const watch: Watch = {
  id: 'acme-web-linear-triage',
  teamId: 'acme-web',
  sourceId: source.id,
  name: 'Triage',
  filter: { statuses: ['Triage'] },
  workflow: 'triage',
  autoAccept: false,
  enabled: true,
  pollMinutes: 15,
  lastPolledAt: null,
};

const linearIssue = {
  identifier: 'ACME-165',
  title: 'The role list of the settings page is empty',
  url: 'https://linear.app/acme/issue/ACME-165',
  updatedAt: '2026-11-09T09:46:36.720Z',
  createdAt: '2026-11-02T10:30:00.000Z',
  dueDate: null,
  estimate: 2,
  priorityLabel: 'High',
  state: { name: 'Triage' },
  assignee: { name: 'Ada Example', email: 'ada@example.com' },
  creator: { name: 'Grace Example' },
  project: null,
  labels: { nodes: [{ name: 'Bug' }] },
};

describe('linear api source adapter', () => {
  it('a poll asks Linear for the issues of the watch and turns them into source issues', async () => {
    // given
    const requests: z.infer<typeof requestBodySchema>[] = [];
    const adapter = createLinearApiSourceAdapter(
      linearGraphql('test-key', async (_url, init) => {
        requests.push(requestBodySchema.parse(JSON.parse(String(init.body))));
        const page = { nodes: [linearIssue], pageInfo: { hasNextPage: false, endCursor: null } };
        return Response.json({ data: { viewer: { email: 'ada@example.com' }, issues: page } });
      }),
    );

    // when
    const issues = await adapter.poll(source, watch);

    // then
    expect(requests[0]?.variables['filter']).toEqual({ team: { name: { eqIgnoreCase: 'Acme Web' } }, state: { name: { in: ['Triage'] } } });
    expect(issues).toEqual([
      {
        externalId: 'ACME-165',
        url: 'https://linear.app/acme/issue/ACME-165',
        title: 'The role list of the settings page is empty',
        body: '',
        sourceStatus: 'Triage',
        sourceUpdatedAt: '2026-11-09T09:46:36.720Z',
        properties: {
          assignee: 'Ada Example',
          priority: 'High',
          estimate: '2 points',
          labels: ['Bug'],
          project: '',
          createdBy: 'Grace Example',
          createdAt: '2026-11-02T10:30:00.000Z',
          dueDate: '',
          assignedToViewer: true,
        },
      },
    ]);
  });

  it('apply looks the assignee up by name and gives the issue to that person', async () => {
    // given
    const requests: z.infer<typeof requestBodySchema>[] = [];
    const target = {
      viewer: { id: 'user-ada' },
      issue: {
        id: 'issue-165',
        state: { name: 'Triage' },
        assignee: { id: 'user-ada' },
        labels: { nodes: [] },
        team: { id: 'team-web', states: { nodes: [] } },
      },
      issueLabels: { nodes: [] },
      users: { nodes: [{ id: 'user-grace' }] },
    };
    const adapter = createLinearApiSourceAdapter(
      linearGraphql('test-key', async (_url, init) => {
        requests.push(requestBodySchema.parse(JSON.parse(String(init.body))));
        return Response.json({ data: requests.length === 1 ? target : { issueUpdate: { success: true } } });
      }),
    );

    // when
    await adapter.apply(source, 'ACME-165', { assignee: 'grace example' });

    // then
    expect(requests.map((request) => request.variables)).toEqual([
      { id: 'ACME-165', label: 'devyard', assignee: 'grace example', findsAssignee: true },
      { id: 'issue-165', input: { assigneeId: 'user-grace' } },
    ]);
  });
});
