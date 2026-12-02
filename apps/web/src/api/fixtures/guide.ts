import type { ItemDetail } from '@devyard/server/api/contract.ts';
import { isTestPath } from '@devyard/server/domain/review-guide.ts';
import type { GuideBlockView, GuideSection, GuideState, ReviewGuideView } from '@devyard/server/domain/review-guide.ts';
import { changesOf, diffOf } from './files.ts';
import { scopePaths } from './scopes.ts';

export const FIXTURE_GUIDE_MS = 4000;

type Placement = number | 'minor';

const DESCRIBED: Record<string, [Placement, string, string, number]> = {
  'apps/frontend/src/App/layout/theme.ts': [
    0,
    'Dark palette',
    'Adds a dark theme next to the light one and picks the default theme per app, so the portal stays light.',
    5,
  ],
  'apps/frontend/src/App/store.ts': [
    0,
    'Theme choice in the store',
    'Keeps the chosen theme in the app store and in local storage, so the choice survives a reload.',
    4,
  ],
  'apps/frontend/src/App/layout/AppBar.tsx': [
    1,
    'Theme switch in the app bar',
    'Adds the switch that toggles the theme; it is hidden in the portal.',
    4,
  ],
  'apps/frontend/src/App/App.tsx': [
    1,
    'Provider follows the choice',
    'The theme provider reads the choice from the store instead of the fixed light theme.',
    3,
  ],
  'apps/frontend/src/Panel/SqlEditor.tsx': [
    2,
    'SQL editor in the dark',
    'The editor takes the vs-dark theme and the disabled color from the palette.',
    3,
  ],
  'apps/frontend/src/AuditLog/AuditDiff.tsx': [
    2,
    'Audit diff colors',
    'The diff of the audit log uses palette colors instead of fixed hex values.',
    2,
  ],
  'apps/frontend/src/App/i18n/de.ts': ['minor', 'Label of the switch', 'One new translation key.', 1],
  'apps/frontend/src/App/i18n/en.ts': ['minor', 'Label of the switch', 'One new translation key.', 1],
  'apps/frontend/src/App/i18n/fr.ts': ['minor', 'Label of the switch', 'One new translation key.', 1],
  'apps/frontend/src/App/layout/theme.test.tsx': ['minor', 'Default theme per app', 'Tests the default theme of the portal and of the admin app.', 2],
  'apps/frontend/src/Dashboard/DashboardAccess.test.tsx': [
    'minor',
    'Dark mode access check',
    'Checks that the dashboard renders in the dark theme.',
    1,
  ],
  'specs/027-theme-switch/spec.md': ['minor', 'Spec of the theme switch', 'The spec the build followed.', 1],
};

const LAYERS = [
  { title: 'Theme model', summary: 'The palettes and where the choice of a person is kept.' },
  { title: 'Switch in the shell', summary: 'How a person changes the theme and how the app applies it.' },
  { title: 'Editors follow the theme', summary: 'The components with their own colors read them from the palette.' },
];

function hunksOf(diff: string): string[] {
  const hunks: string[][] = [];
  for (const line of diff.split('\n').slice(3)) {
    if (line.startsWith('@@')) hunks.push([line]);
    else hunks.at(-1)?.push(line);
  }
  return hunks.map((lines) => lines.join('\n').trimEnd());
}

function sectionOf(path: string, placement: Placement): GuideSection {
  if (isTestPath(path)) return 'tests';
  return placement === 'minor' ? 'minor' : 'main';
}

function emptyGuide(): ReviewGuideView {
  return {
    enabled: true,
    canGenerate: true,
    state: 'none',
    error: '',
    agent: '',
    model: '',
    costUsd: null,
    startedAt: null,
    endedAt: null,
    outdated: [],
    layers: [],
    minor: [],
    tests: [],
    unguided: [],
  };
}

function runningGuide(guide: ReviewGuideView): ReviewGuideView {
  return { ...guide, state: 'running', error: '', startedAt: new Date().toISOString(), endedAt: null };
}

function finishedGuide(item: ItemDetail, scope: string): ReviewGuideView {
  const paths = scopePaths(item, scope);
  const blocks = changesOf(item).checkouts.flatMap((checkout) =>
    checkout.files
      .filter((file) => paths === null || paths.includes(file.path))
      .map((file, index) => {
        const [placement = 0, title = '', description = '', criticality = 0] = DESCRIBED[file.path] ?? [];
        const block: GuideBlockView = {
          id: `B${index + 1}`,
          repository: checkout.repository,
          path: file.path,
          status: file.status,
          title,
          description,
          criticality,
          section: sectionOf(file.path, placement),
          hunks: hunksOf(diffOf(checkout.repository, file.path)),
        };
        return { placement, block };
      }),
  );
  const ordered = (wanted: GuideSection) => blocks.filter(({ block }) => block.section === wanted).map(({ block }) => block);
  const layers = LAYERS.map((layer, index) => ({
    ...layer,
    blocks: blocks.filter(({ placement, block }) => placement === index && block.section === 'main').map(({ block }) => block),
  })).filter((layer) => layer.blocks.length > 0);
  return {
    ...emptyGuide(),
    state: 'finished',
    agent: 'claude',
    model: 'claude-sonnet-5-5',
    costUsd: 0.18,
    startedAt: new Date(Date.now() - 95_000).toISOString(),
    endedAt: new Date().toISOString(),
    layers,
    minor: ordered('minor'),
    tests: ordered('tests'),
  };
}

const guides = new Map<string, ReviewGuideView>();

const DAY_MS = 24 * 60 * 60_000;

const OUTDATED_SEED = 'ACME-174/pr-acme-web-427';

function outdatedGuide(item: ItemDetail, scope: string): ReviewGuideView {
  return {
    ...finishedGuide(item, scope),
    startedAt: new Date(Date.now() - DAY_MS - 95_000).toISOString(),
    endedAt: new Date(Date.now() - DAY_MS).toISOString(),
    outdated: ['2 files changed since the guide: AppBar.tsx, theme.ts.'],
  };
}

export function fixtureGuide(item: ItemDetail, scope: string): ReviewGuideView {
  const key = `${item.key}/${scope}`;
  return guides.get(key) ?? (key === OUTDATED_SEED ? outdatedGuide(item, scope) : emptyGuide());
}

export function fixtureGuideStatus(item: ItemDetail, scope: string): { state: GuideState; outdated: boolean } {
  const guide = fixtureGuide(item, scope);
  return { state: guide.state, outdated: guide.state !== 'running' && guide.outdated.length > 0 };
}

export function startFixtureGuide(item: ItemDetail, scope: string): void {
  guides.set(`${item.key}/${scope}`, runningGuide(fixtureGuide(item, scope)));
}

export function finishFixtureGuide(item: ItemDetail, scope: string): void {
  guides.set(`${item.key}/${scope}`, finishedGuide(item, scope));
}
