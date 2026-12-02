import type { ChangesView, ItemDetail, LiveView } from '@devyard/server/api/contract.ts';

const ACTIVITY = [
  'Read: docs/items/ACME-181-site-in-report-header/README.md',
  'Read: AGENTS.md',
  'Grep: ReportHeader in apps/frontend/src',
  'Read: apps/frontend/src/Report/ReportHeader.tsx',
  'Read: apps/frontend/src/App/useSite.ts',
  'Bash: git log --oneline -5 -- apps/frontend/src/Report',
  'Thinking about where the site name comes from in portal mode',
  'Read: apps/frontend/src/App/layout/AppBar.tsx',
  'Edit: docs/items/ACME-181-site-in-report-header/decisions.md',
  'Grep: useIsPortalApp in apps/frontend/src',
  'Read: apps/frontend/src/App/portal/useIsPortalApp.ts',
  'Edit: docs/items/ACME-181-site-in-report-header/spec.md',
  'Bash: pnpm verify',
  'Write: .devyard/result.json',
];

const SECONDS_PER_LINE = 14;

export function liveOf(item: ItemDetail): LiveView {
  const active = item.steps.find((candidate) => candidate.state === 'running');
  const startedAt = active?.startedAt ?? new Date().toISOString();
  const seconds = (Date.now() - Date.parse(startedAt)) / 1000;
  const shown = Math.min(ACTIVITY.length, Math.max(1, Math.floor(seconds / SECONDS_PER_LINE)));
  const activity = ACTIVITY.slice(0, shown);
  return {
    stepName: active?.name ?? '',
    agent: active ? `${active.agent} ${active.model} ${active.effort}` : '',
    startedAt,
    lastOutputAt: new Date(Date.now() - 3000).toISOString(),
    activity,
    changedFiles: activity.filter((line) => line.startsWith('Edit: ') || line.startsWith('Write: ')).map((line) => line.slice(line.indexOf(' ') + 1)),
  };
}

export function changesOf(item: ItemDetail): Pick<ChangesView, 'checkouts'> {
  if (item.key !== 'ACME-174') {
    return item.steps.length === 0
      ? { checkouts: [] }
      : {
          checkouts: item.repositories.map((repository) => ({
            repository,
            base: 'main',
            files: [{ path: 'apps/frontend/src/App/App.tsx', status: 'M', added: 12, removed: 3 }],
          })),
        };
  }
  return {
    checkouts: [
      {
        repository: 'acme-web',
        base: 'main',
        files: [
          { path: 'apps/frontend/src/App/App.tsx', status: 'M', added: 9, removed: 2 },
          { path: 'apps/frontend/src/App/layout/AppBar.tsx', status: 'M', added: 14, removed: 3 },
          { path: 'apps/frontend/src/App/layout/theme.ts', status: 'M', added: 41, removed: 4 },
          { path: 'apps/frontend/src/App/layout/theme.test.tsx', status: 'A', added: 88, removed: 0 },
          { path: 'apps/frontend/src/App/store.ts', status: 'A', added: 37, removed: 0 },
          { path: 'apps/frontend/src/App/i18n/de.ts', status: 'M', added: 1, removed: 0 },
          { path: 'apps/frontend/src/App/i18n/en.ts', status: 'M', added: 1, removed: 0 },
          { path: 'apps/frontend/src/App/i18n/fr.ts', status: 'M', added: 1, removed: 0 },
          { path: 'apps/frontend/src/Panel/SqlEditor.tsx', status: 'M', added: 7, removed: 5 },
          { path: 'apps/frontend/src/AuditLog/AuditDiff.tsx', status: 'M', added: 6, removed: 6 },
          { path: 'apps/frontend/src/Dashboard/DashboardAccess.test.tsx', status: 'M', added: 5, removed: 0 },
          { path: 'specs/027-theme-switch/spec.md', status: 'A', added: 64, removed: 0 },
        ],
      },
    ],
  };
}

export function diffOf(repository: string, path: string): string {
  if (path.endsWith('theme.ts')) {
    return `diff --git a/${path} b/${path}
--- a/${path}
+++ b/${path}
@@ -1,12 +1,49 @@
-import { defaultTheme } from 'react-admin';
+import { defaultDarkTheme, defaultTheme } from 'react-admin';
+import type { RaThemeOptions } from 'react-admin';

-export const theme = {
+const fieldDefaults = {
+  MuiTextField: { defaultProps: { variant: 'outlined', size: 'small' } },
+};
+
+export const lightTheme: RaThemeOptions = {
   ...defaultTheme,
   palette: { ...defaultTheme.palette, secondary: { main: '#ff6900' } },
-  components: { MuiTextField: { defaultProps: { variant: 'outlined' } } },
+  components: { ...defaultTheme.components, ...fieldDefaults },
 };
+
+export const darkTheme: RaThemeOptions = {
+  ...defaultDarkTheme,
+  palette: { ...defaultDarkTheme.palette, secondary: { main: '#ff6900' } },
+  components: { ...defaultDarkTheme.components, ...fieldDefaults },
+};
+
+export function getAdminThemes(isPortalApp: boolean) {
+  return isPortalApp
+    ? { theme: lightTheme, darkTheme: null, defaultTheme: 'light' as const }
+    : { theme: lightTheme, darkTheme, defaultTheme: 'light' as const };
+}
`;
  }
  return `diff --git a/${path} b/${path}
--- a/${path}
+++ b/${path}
@@ -14,9 +14,14 @@ export function ${repository === 'acme-api' ? 'Section' : 'Component'}() {
   const translate = useTranslate();
-  const color = '#c4c4c4';
+  const theme = useTheme();
+  const color = theme.palette.action.disabled;
   return (
     <Box sx={{ borderColor: color }}>
-      <Editor theme="vs" />
+      <Editor theme={theme.palette.mode === 'dark' ? 'vs-dark' : 'vs'} />
     </Box>
   );
 }
`;
}

const RESULT = `{
  "outcome": "built",
  "summary": [
    "Added the requested dark-theme screenshots of a report with a data table and seven chart types."
  ],
  "reviewPoints": [
    "Author-set table text colors (dark green) are hard to read in the dark theme.",
    "Perses pie labels overflow onto the dark background."
  ],
  "reason": "",
  "expectedRounds": 0,
  "questions": 0
}
`;

const MESSAGE = `# ACME-174: build round 2

## What I did

You asked for screenshots of a report with a data table and different charts in the dark theme. They are in \`.devyard/evidence/\`, steps 12 to 16.

- I made no code change in acme-web this round. The build of round 1 stays as it is.
- The local stack has no Databricks, so I created a test report through the API and gave its panels mock rows in the browser.
- \`pnpm verify\` passes (35/35 tasks).

## What the reviewer must know

1. **Table cell colors that a report author sets stay as set.** The test table colors "DONE" with \`#1b5e20\` (dark green). On the dark background it is almost unreadable (steps 15 and 16).
2. **The Perses pie chart draws its slice labels inside the slices.** When a slice is narrow, the label overflows past the slice edge ("IN_" of "IN_PROGRESS: 310" in step 13).

## Manual check

1. Open the app directly, open a report with a table and charts, and click the sun/moon icon next to the language menu.
2. Reload, then open another site: the theme stays dark.
3. Open the app inside the Acme portal: it is light and shows no icon.
`;

const GATE_LOG = `$ pnpm verify
$ dotenv -c -- turbo run build lint check-types test check-docs
  Packages in scope: frontend, backend, shared-types, tokens, users-directory
  Running build, lint, check-types, test, check-docs in 11 packages

 Tasks:    35 successful, 35 total
Cached:    21 cached, 35 total
  Time:    3m51.204s
`;

const DECISIONS = `# Decisions

## 001: The theme store is browser-wide

- Status: Answered
- Confidence: 0.8
- Source: a person, in round 1

### Question

Does the app remember the theme per browser or per site?

### Answer

Per browser: one value for every site, so the user selects the theme once.
`;

export function fileTextOf(path: string): string {
  if (path.endsWith('result.json')) return RESULT;
  if (path.endsWith('message.md')) return MESSAGE;
  if (path.endsWith('.log') && path.includes('gate-')) return GATE_LOG;
  if (path.endsWith('agent.log')) return ACTIVITY.join('\n');
  if (path.endsWith('questions.json')) return '[]\n';
  if (path.endsWith('decisions.md')) return DECISIONS;
  if (path.endsWith('spec.md')) {
    return '# Feature Specification: Theme switch in standalone mode\n\n**Status**: Implemented\n\n## User Scenarios\n\n1. **Given** the app in standalone mode, **when** the user clicks the theme button, **then** the whole app switches to the dark theme.\n2. **Given** a stored dark choice, **when** the user opens another site, **then** the app stays dark.\n3. **Given** portal mode, **then** the app is light and shows no theme button.\n\n## Requirements\n\n- **FR-001**: The app bar shows the react-admin theme button next to the language menu.\n- **FR-002**: The first visit is light.\n- **FR-003**: The browser remembers the choice across sites and releases.\n';
  }
  if (path.endsWith('.md'))
    return `# ${path.split('/').at(-1) ?? path}\n\n**Status**: Assumed\n\nThe decision record of the ticket, written by the specify step.\n`;
  return `The file ${path}.\n`;
}
