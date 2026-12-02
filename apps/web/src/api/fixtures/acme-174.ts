import type { ItemDetail } from '@devyard/server/api/contract.ts';
import { gateChecks, itemDetail, opus, pullRequest, score, step } from './builders.ts';
import { screenshotUrl } from './media.ts';
import { linearPreview } from './source-updates.ts';
import { hoursAgo, minutesAgo, ORGANIZATION, TEAM } from './workflows.ts';

const KEY = 'ACME-174';
const ITEM_DOCS = 'docs/items/ACME-174-dark-mode-toggle-standalone';

const SCREENSHOTS = [
  '01-first-visit-light-although-system-is-dark.png',
  '02-tooltip-toggle-theme.png',
  '03-dark-theme-reporting-menu-and-tree.png',
  '04-dark-theme-dashboard-list.png',
  '05-dark-theme-report-form.png',
  '06-dark-theme-panel-editor-with-sql-editor.png',
  '07-dark-theme-about-dialog.png',
  '08-dark-theme-after-reload.png',
  '09-dark-theme-on-another-site.png',
  '10-german-tooltip-design-wechseln.png',
  '11-portal-mode-light-without-toggle.png',
  '12-light-report-charts-for-comparison.png',
  '13-dark-report-stat-gauge-pie-line-bar-stacked-bucket-charts.png',
  '14-dark-report-line-chart-tooltip.png',
  '15-dark-report-table-with-data.png',
  '16-light-report-table-for-comparison.png',
];

const VIDEOS = ['dark-mode-report-with-data.webm', 'dark-mode-toggle.webm'];

const DESCRIPTION = `Users of acme-web who open the app directly (standalone mode, not inside the Acme portal) ask for a dark theme. Long sessions in the reporting screens in a dim office are tiring with the light theme.

## What we want

- A control in the app bar switches between the light and the dark theme.
- The whole app stays readable in the dark theme: menus, lists, forms, dialogs, charts and the SQL editor.
- The browser remembers the choice.
- Inside the Acme portal nothing changes: the portal owns the look.

## Out of scope

- A dark theme for acme-admin.
- Per-user settings in the backend.`;

const QUESTIONS_ROUND_TWO = 'Q1: a\nQ2: a\nQ3: a\nQ4: A\nQ5: a';

export function acme174(): ItemDetail {
  const steps = [
    step({
      name: '01-specify',
      phase: 'specifying',
      startedAt: hoursAgo(28.5),
      minutes: 2.7,
      outcome: 'needs-input',
      summary: [
        'acme-admin has one light theme; react-admin 5.6.3 already offers a dark theme prop and a theme button.',
        'Portal mode is known by useIsPortalApp() and has its own app bar, so no dark theme and no control there is assumed.',
        "About 514 fixed color values in 50 frontend files make the scope of 'the whole app stays readable' the least certain decision (0.55).",
        '9 decision records written: 4 Assumed, 5 Open. One round is expected.',
      ],
      files: ['prompt.md', 'message.md', 'questions.json', 'result.json', 'agent.log'],
      usage: opus(1.05, 41_200, 18_400, 1_310_000),
    }),
    step({
      name: '02-specify',
      phase: 'specifying',
      startedAt: hoursAgo(28),
      minutes: 2.7,
      outcome: 'needs-input',
      summary: [
        'Change of direction followed: the work moves from acme-admin to acme-web; the 9 acme-admin records are Withdrawn.',
        'Only 39 fixed colors in 10 files of acme-web and the SQL editor need work.',
        '5 open questions (control and text, first visit, memory scope, screen scope, colors); 5 records Assumed.',
      ],
      files: ['prompt.md', 'message.md', 'questions.json', 'result.json', 'agent.log'],
      usage: opus(1.19, 46_800, 20_100, 1_520_000),
    }),
    step({
      name: '03-specify',
      phase: 'specifying',
      round: 2,
      startedAt: hoursAgo(26.8),
      minutes: 1.8,
      outcome: 'spec-ready',
      summary: [
        'The developer answered all five questions of round 1 with the recommendations: records 011 to 015 are Answered.',
        'Memory per browser across sites and releases: new Assumed record 020.',
        'Wrote the ticket README and the spec.',
      ],
      usage: opus(0.86, 32_900, 14_700, 980_000),
    }),
    step({
      name: '04-build',
      phase: 'building',
      startedAt: hoursAgo(25.9),
      minutes: 33.6,
      outcome: 'built',
      summary: [
        'Dark theme with a react-admin theme button in the standalone app bar (en/de/fr tooltip); portal mode stays light without the button.',
        'The selection lives in a browser-wide store, so another site, a release or a logout keeps it; the first visit is light.',
        'Fixed light colors became theme colors (SQL editor in vs-dark, audit log diffs, borders, overlay, sidebar rail).',
        'Two tests added, and a racy DashboardAccess test fixed; pnpm verify passes.',
      ],
      usage: opus(6.25, 212_400, 88_900, 9_840_000),
      scores: [
        score('score-acme-174-04', 0.52, hoursAgo(25.2), {
          summary: 'The build passed the gate, but the review found two blocking issues that the build prompt asks to check.',
          criteria: [
            { name: 'Gate first time', score: 1, note: 'The gate passed after this round.' },
            { name: 'Review findings', score: 0.2, note: 'Two [blocking] findings: the portal mode and the SQL editor colors.' },
            { name: 'Person changes', score: 0.4, note: 'The person asked for dark screenshots of the charts.' },
          ],
          promptIssues: [
            {
              quote: 'When it changes what a user sees, run the UI check',
              problem: 'The prompt does not say to check every mode of the app, so the portal mode was missed.',
              suggestion: 'Name the modes and the themes that a visible change must be checked in.',
            },
          ],
        }),
      ],
    }),
    step({
      name: '05-gate',
      phase: 'gate',
      kind: 'command',
      startedAt: hoursAgo(25.3),
      minutes: 4.2,
      outcome: 'passed',
      gate: gateChecks('acme-web'),
    }),
    step({
      name: '06-review',
      phase: 'reviewing',
      startedAt: hoursAgo(25.2),
      minutes: 3.4,
      outcome: 'reviewed',
      summary: [
        'Diff checked against the spec, decisions 010 to 022 and the AGENTS.md rules of acme-web.',
        'One [should] finding, no blocking finding.',
      ],
      reviewPoints: ['[should] The theme button has no aria-label of its own; screen readers read only the tooltip text.'],
      files: ['prompt.md', 'message.md', 'result.json', 'agent.log'],
      usage: opus(0.72, 58_300, 6_200, 1_140_000),
    }),
    step({
      name: '07-build',
      phase: 'building',
      round: 2,
      startedAt: hoursAgo(22.6),
      minutes: 6.1,
      outcome: 'built',
      summary: [
        'Added the requested dark-theme screenshots of a report with a data table and seven chart types, with a light version of each for comparison.',
        'No code change this round. The round 1 acceptance walk ran again (16 screenshots, 2 videos).',
        'Two open points for review: author-set table text colors and Perses pie labels.',
      ],
      scores: [score('score-acme-174-07', 0.86, hoursAgo(22.3), { summary: 'The round did what the person asked and named its open points.' })],
      reviewPoints: [
        'Author-set table text colors (dark green) are hard to read in the dark theme.',
        'Perses pie labels overflow onto the dark background.',
      ],
      usage: opus(2.6, 96_100, 31_800, 3_960_000),
    }),
    step({
      name: '08-gate',
      phase: 'gate',
      kind: 'command',
      startedAt: hoursAgo(22.5),
      minutes: 3.9,
      outcome: 'passed',
      gate: gateChecks('acme-web'),
    }),
  ];

  const evidenceBase = `/api/orgs/${ORGANIZATION}/teams/${TEAM}/items/${KEY}/files/steps/07-build/evidence/`;

  return itemDetail({
    key: KEY,
    title: 'Dark mode toggle for acme-web in standalone mode',
    description: DESCRIPTION,
    workflow: 'feature',
    phase: 'code-review',
    form: 'code-review',
    repositories: ['acme-web'],
    branch: 'feat/dark-mode-toggle-for-acme-web-in-standalone',
    pullRequests: [
      pullRequest('acme-web', 427, '[ACME-174] Dark mode toggle in standalone mode', 'changes-requested'),
      pullRequest('acme-web', 428, '[ACME-174] Editors follow the dark theme', 'draft'),
    ],
    sourceStatus: 'In Review',
    sourceUpdatePreviews: {
      actions: { done: linearPreview('done', 'Done', 'qa@acme.example') },
      settled: linearPreview('settled', 'Done'),
      dropped: linearPreview('dropped', 'Canceled'),
    },
    sourceComments: [
      {
        author: 'ada',
        createdAt: hoursAgo(50),
        body: 'Does the SQL editor follow the theme too? The night shift spends most of its time there.',
        url: 'https://linear.app/acme/issue/ACME-174/dark-mode-toggle-for-acme-web-in-standalone-mode#comment-1',
      },
      {
        author: 'grace',
        createdAt: hoursAgo(49),
        body: 'Yes, the whole app. Charts can keep their colors for now; see `docs/theme.md` for the palette.',
        url: 'https://linear.app/acme/issue/ACME-174/dark-mode-toggle-for-acme-web-in-standalone-mode#comment-2',
      },
    ],
    decisions: { open: 0, answered: 5, assumed: 8 },
    reviewPoints: [
      { step: '07-build', text: 'Author-set table text colors (dark green) are hard to read in the dark theme.', fromReviewer: false },
      { step: '07-build', text: 'Perses pie labels overflow onto the dark background.', fromReviewer: false },
      {
        step: '06-review',
        text: '[should] The theme button has no aria-label of its own; screen readers read only the tooltip text.',
        fromReviewer: true,
      },
    ],
    evidence: [
      ...VIDEOS.map((name) => ({ name, url: `${evidenceBase}${name}`, kind: 'video' as const })),
      ...SCREENSHOTS.map((name, index) => ({ name, url: screenshotUrl(name, index), kind: 'image' as const })),
    ],
    steps,
    messages: [
      {
        id: 'm1',
        author: 'devyard',
        userName: null,
        steer: null,
        body: '**Round 1 of questions.** 5 decisions are open. The form on the page lists them with a recommendation each.',
        attachments: [],
        createdAt: hoursAgo(28.4),
      },
      {
        id: 'm2',
        author: 'person',
        userName: 'Local developer',
        steer: null,
        body: 'Change of direction: the dark mode belongs in **acme-web**, not in acme-admin. acme-admin stays as it is.',
        attachments: [
          {
            id: 'att-header',
            name: 'screenshot-header-dark.png',
            mediaType: 'image/png',
            size: 184_320,
            url: screenshotUrl('screenshot-header-dark.png', 4),
          },
          { id: 'att-log', name: 'console.log', mediaType: 'text/plain', size: 3_410, url: 'data:text/plain,theme%20key%20missing' },
        ],
        createdAt: hoursAgo(28.1),
      },
      {
        id: 'm3',
        author: 'devyard',
        userName: null,
        steer: null,
        body: 'The work moved to acme-web. 5 questions are open again, with new options for the smaller scope (39 fixed colors in 10 files).',
        attachments: [],
        createdAt: hoursAgo(27.9),
      },
      { id: 'm4', author: 'person', userName: 'Local developer', steer: null, body: QUESTIONS_ROUND_TWO, attachments: [], createdAt: hoursAgo(26.9) },
      {
        id: 'm5',
        author: 'devyard',
        userName: null,
        steer: null,
        body: `**Spec ready.** In standalone mode, acme-web shows a theme icon button next to the language menu. It switches the whole app, including the SQL editor. The browser remembers the choice for every site and across releases.\n\nSpec: \`${ITEM_DOCS}/spec.md\``,
        attachments: [],
        createdAt: hoursAgo(26.7),
      },
      { id: 'm6', author: 'person', userName: 'Local developer', steer: null, body: 'Approved.', attachments: [], createdAt: hoursAgo(26) },
      {
        id: 'm7',
        author: 'devyard',
        userName: null,
        steer: null,
        body: '**Build round 1 passed the gate.** Dark theme, the theme button, a browser-wide store and theme colors in place of fixed light colors. 11 screenshots and a video.',
        attachments: [],
        createdAt: hoursAgo(25.1),
      },
      {
        id: 'm8',
        author: 'person',
        userName: 'Local developer',
        steer: null,
        body: 'Please add dark screenshots of a report with a data table and different chart types, each with a light version for comparison.',
        attachments: [],
        createdAt: hoursAgo(22.7),
      },
      {
        id: 'm9',
        author: 'devyard',
        userName: null,
        steer: null,
        body: '**Build round 2 passed the gate.** No code change: the new screenshots are steps 12 to 16. Two points need your choice: table text colors set by report authors, and the Perses pie labels.',
        attachments: [],
        createdAt: hoursAgo(22.4),
      },
    ],
    links: [
      {
        repository: 'acme-web',
        branchUrl: 'https://github.com/acme/acme-web/tree/feat/dark-mode-toggle-for-acme-web-in-standalone',
        pullRequestUrl: 'https://github.com/acme/acme-web/pull/427',
        pullRequestLabel: '#427',
        pullRequestTitle: '[ACME-174] Dark mode toggle in standalone mode',
      },
    ],
    itemDocFiles: [`${ITEM_DOCS}/README.md`, `${ITEM_DOCS}/decisions.md`, `${ITEM_DOCS}/spec.md`],
    createdAt: hoursAgo(29),
    updatedAt: minutesAgo(22.4 * 60),
  });
}
