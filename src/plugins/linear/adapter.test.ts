import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { Source, Watch } from '../../domain/work.ts';
import { createLinearSourceAdapter, OUTPUT_FILE } from './adapter.ts';

const RECORDED_ISSUE_LIST = fileURLToPath(new URL('./fixtures/issue-list.json', import.meta.url));

const runsDirs: string[] = [];

afterEach(() => {
  for (const dir of runsDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('linear source adapter', () => {
  it('a poll turns the recorded issue list of the agent into source issues in the status order', async () => {
    // given
    const runsDir = mkdtempSync(join(tmpdir(), 'devyard-linear-'));
    runsDirs.push(runsDir);
    const prompts: string[] = [];
    const adapter = createLinearSourceAdapter({
      runsDir,
      runAgent: async (_source, prompt, logFile) => {
        prompts.push(prompt);
        copyFileSync(RECORDED_ISSUE_LIST, join(dirname(logFile), OUTPUT_FILE));
      },
    });
    const source: Source = {
      id: 'acme-web-linear',
      teamId: 'acme-web',
      kind: 'linear',
      name: 'Linear',
      updates: {},
      writeBack: { title: true, description: false },
      config: { team: 'Acme Web', label: 'devyard', statusOrder: ['Current Sprint', 'Blocked', 'Epics'] },
    };
    const watch: Watch = {
      id: 'acme-web-linear-backlog',
      teamId: 'acme-web',
      sourceId: source.id,
      name: 'Backlog',
      filter: { labels: ['accepted'] },
      workflow: 'triage',
      autoAccept: false,
      enabled: true,
      pollMinutes: 15,
      lastPolledAt: null,
    };

    // when
    const issues = await adapter.poll(source, watch);

    // then
    expect(prompts[0]).toContain('the team "Acme Web"');
    expect(prompts[0]).toContain('every one of these labels: "accepted"');
    expect(issues.map((issue) => issue.externalId)).toEqual(['ACME-174', 'ACME-23']);
    expect(issues[0]).toEqual({
      externalId: 'ACME-174',
      url: 'https://linear.app/acme/issue/ACME-174/show-the-failed-orders',
      title: 'Show the failed orders on the dashboard',
      body: '',
      sourceStatus: 'Current Sprint',
      sourceUpdatedAt: '2026-11-10T09:56:02.501Z',
      properties: {
        assignee: 'Ada Example',
        priority: 'High',
        estimate: '2 Points',
        labels: ['Accepted'],
        project: '',
        createdBy: 'Ada Example',
        createdAt: '2026-11-02T09:56:02.501Z',
        dueDate: '',
        assignedToViewer: true,
      },
    });
  });
});
