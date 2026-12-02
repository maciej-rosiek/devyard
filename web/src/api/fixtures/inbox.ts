import type { InboxEntryView } from '../../../../src/api/contract.ts';
import type { IssueGroup, IssueOwner, SourceComment } from '../../../../src/domain/work.ts';
import { startPreviewOf } from './source-updates.ts';
import { hoursAgo, minutesAgo } from './workflows.ts';

interface EntryDraft {
  externalId: string;
  title: string;
  body: string;
  sourceStatus: string;
  priority: string;
  labels: string[];
  seenHoursAgo: number;
  state?: InboxEntryView['state'];
  itemKey?: string;
  unread?: boolean;
  watchName?: string;
  group: IssueGroup;
  parentId?: string;
  owner?: IssueOwner;
  comments?: SourceComment[];
  asksAtStart?: boolean;
}

const REPORTS: IssueGroup = {
  key: 'ACME-100',
  title: 'Reports that key users trust',
  url: 'https://linear.app/acme/project/reports',
  open: true,
  rank: 0,
};

const EDITOR: IssueGroup = { key: 'ACME-140', title: 'A calmer SQL editor', url: 'https://linear.app/acme/project/editor', open: false, rank: 1 };

export const INBOX_HIDDEN_STATUSES = ['Done'];

export const FIXTURE_DESCRIPTION =
  'A key user reported it in the support channel. The numbers of the hourly chart and the shift report differ for the night shift.\n\n## What we know\n\n- It started after the release of last week.\n- Only one site shows it.';

function entry(draft: EntryDraft): InboxEntryView {
  const slug = draft.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-$/, '');
  return {
    id: `entry-${draft.externalId}`,
    sourceKind: 'linear',
    sourceName: 'Linear',
    watchName: draft.watchName ?? 'Backlog of Acme Web',
    externalId: draft.externalId,
    url: `https://linear.app/acme/issue/${draft.externalId}/${slug}`,
    title: draft.title,
    body: draft.body,
    comments: draft.comments ?? [],
    startUpdate: draft.asksAtStart ? startPreviewOf('Linear') : null,
    sourceStatus: draft.sourceStatus,
    laneId: draft.group.key,
    sourceUpdatedAt: hoursAgo(draft.seenHoursAgo),
    properties: { priority: draft.priority, labels: draft.labels, team: 'Web', estimate: 2 },
    issueKey: draft.externalId,
    parentId: draft.parentId ?? null,
    group: draft.group,
    owner: draft.owner ?? 'none',
    state: draft.state ?? 'new',
    itemKey: draft.itemKey ?? null,
    acceptedChildren: 0,
    ancestorOwnedByYou: false,
    seenAt: hoursAgo(draft.seenHoursAgo),
    readAt: draft.unread ? null : hoursAgo(draft.seenHoursAgo),
    updatedAt: minutesAgo(draft.seenHoursAgo * 40),
  };
}

export function seedInbox(): InboxEntryView[] {
  return [
    entry({
      externalId: 'ACME-196',
      asksAtStart: true,
      group: REPORTS,
      owner: 'you',
      title: 'Hourly chart and shift report disagree for the night shift',
      body: '',
      sourceStatus: 'Triage',
      priority: 'High',
      labels: ['bug'],
      seenHoursAgo: 0.3,
      unread: true,
      watchName: 'Triage of Acme Web',
    }),
    entry({
      externalId: 'ACME-191',
      asksAtStart: true,
      group: REPORTS,
      parentId: 'ACME-196',
      title: 'Pin a report to the top of the report tree',
      body: 'Key users open the same three reports every morning. They want to pin a report so it stays at the top of the tree.\n\n## Acceptance criteria\n\n- A pin icon on hover of a report in the tree.\n- Pinned reports show in a "Pinned" group at the top, per user.\n- The pin survives a reload and a release.',
      sourceStatus: 'Current Sprint',
      priority: 'Medium',
      labels: ['frontend', 'key users'],
      seenHoursAgo: 0.6,
      comments: [
        {
          author: 'ada',
          createdAt: hoursAgo(30),
          body: 'Should the pin follow the user to another site, or stay per site?',
          url: 'https://linear.app/acme/issue/ACME-191/pin-a-report-to-the-top-of-the-report-tree#comment-1',
        },
        {
          author: 'grace',
          createdAt: hoursAgo(5),
          body: 'Per user and across sites. Two details from the key users:\n\n- At most **ten** pins.\n- Keep the order in which they pinned.',
          url: '',
        },
      ],
    }),
    entry({
      externalId: 'ACME-192',
      asksAtStart: true,
      group: EDITOR,
      owner: 'you',
      title: 'The SQL editor loses the cursor after a format',
      body: 'After **Format SQL** the cursor jumps to the first line. Expected: it stays in the statement the user edited.\n\nSteps:\n\n1. Open a panel editor.\n2. Write a query with three statements, put the cursor in the third.\n3. Click Format SQL.',
      sourceStatus: 'Backlog',
      priority: 'High',
      labels: ['bug'],
      seenHoursAgo: 2.4,
    }),
    entry({
      externalId: 'ACME-193',
      group: EDITOR,
      title: 'Show the query time of a panel in its menu',
      body: 'For slow dashboards we want to see which panel is slow. The panel menu could show the time of the last query.',
      sourceStatus: 'Backlog',
      priority: 'Low',
      labels: ['frontend', 'performance'],
      seenHoursAgo: 6,
    }),
    entry({
      externalId: 'ACME-194',
      group: REPORTS,
      parentId: 'ACME-196',
      owner: 'other',
      title: 'Translate the report tree search hint into French',
      body: 'The search field of the report tree shows its hint in English for French users.',
      sourceStatus: 'Estimated Backlog',
      priority: 'Low',
      labels: ['i18n'],
      seenHoursAgo: 26,
    }),
    entry({
      externalId: 'ACME-189',
      group: REPORTS,
      title: 'Rename "Hourly chart" to "Hourly throughput"',
      body: 'The name of the chart in the menu and the page title, in en, de and fr.',
      sourceStatus: 'Todo',
      priority: 'Low',
      labels: ['i18n'],
      seenHoursAgo: 30,
      state: 'accepted',
      itemKey: 'ACME-189',
    }),
    entry({
      externalId: 'ACME-195',
      group: REPORTS,
      parentId: 'ACME-196',
      owner: 'you',
      title: 'Show the shift boundaries in the hourly chart',
      body: '',
      sourceStatus: '',
      priority: 'Medium',
      labels: ['frontend'],
      seenHoursAgo: 1.2,
    }),
    entry({
      externalId: 'ACME-170',
      group: EDITOR,
      owner: 'you',
      title: 'Export a report as CSV',
      body: 'Key users copy report tables into spreadsheets by hand.',
      sourceStatus: 'In Progress',
      priority: 'Medium',
      labels: ['frontend'],
      seenHoursAgo: 40,
    }),
    entry({
      externalId: 'ACME-171',
      group: EDITOR,
      parentId: 'ACME-170',
      owner: 'you',
      title: 'CSV export endpoint',
      body: '',
      sourceStatus: 'In Progress',
      priority: 'Medium',
      labels: ['backend'],
      seenHoursAgo: 40,
      state: 'accepted',
      itemKey: 'ACME-171',
    }),
    entry({
      externalId: 'ACME-172',
      group: EDITOR,
      parentId: 'ACME-170',
      owner: 'you',
      title: 'Export button in the report toolbar',
      body: '',
      sourceStatus: 'Done',
      priority: 'Medium',
      labels: ['frontend'],
      seenHoursAgo: 41,
    }),
    entry({
      externalId: 'ACME-197',
      group: REPORTS,
      owner: 'other',
      title: 'Shift report totals per site',
      body: 'A colleague owns the totals per site. Its subtasks are not yours to start.',
      sourceStatus: 'Backlog',
      priority: 'Medium',
      labels: ['reports'],
      seenHoursAgo: 30,
    }),
    entry({
      externalId: 'ACME-198',
      group: REPORTS,
      parentId: 'ACME-197',
      title: 'Totals per site in the CSV export',
      body: 'Unassigned, under the task of a colleague.',
      sourceStatus: 'Backlog',
      priority: 'Low',
      labels: ['reports'],
      seenHoursAgo: 30,
      unread: true,
    }),
    entry({
      externalId: 'ACME-150',
      group: EDITOR,
      title: 'Dashboards as PDF by mail every Monday',
      body: 'A scheduled PDF mail of a dashboard.',
      sourceStatus: 'Backlog',
      priority: 'No priority',
      labels: [],
      seenHoursAgo: 90,
      state: 'dismissed',
    }),
  ];
}
