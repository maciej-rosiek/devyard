import type { ChangesView, CheckoutSync, ItemDetail, ReviewScopeView } from '../../../../src/api/contract.ts';
import { changesOf } from './files.ts';

interface FixtureScope {
  id: string;
  label: string;
  title: string;
  draft: boolean;
  paths: string[] | null;
}

const ACME_174_SCOPES: FixtureScope[] = [
  {
    id: 'pr-acme-web-427',
    label: 'acme-web#427',
    title: '[ACME-174] Dark mode toggle in standalone mode',
    draft: false,
    paths: [
      'apps/frontend/src/App/App.tsx',
      'apps/frontend/src/App/layout/AppBar.tsx',
      'apps/frontend/src/App/layout/theme.ts',
      'apps/frontend/src/App/layout/theme.test.tsx',
      'apps/frontend/src/App/store.ts',
      'apps/frontend/src/App/i18n/de.ts',
      'apps/frontend/src/App/i18n/en.ts',
      'apps/frontend/src/App/i18n/fr.ts',
      'specs/027-theme-switch/spec.md',
    ],
  },
  {
    id: 'pr-acme-web-428',
    label: 'acme-web#428',
    title: '[ACME-174] Editors follow the dark theme',
    draft: true,
    paths: [
      'apps/frontend/src/Panel/SqlEditor.tsx',
      'apps/frontend/src/AuditLog/AuditDiff.tsx',
      'apps/frontend/src/Dashboard/DashboardAccess.test.tsx',
    ],
  },
];

const ALL: FixtureScope = { id: 'all', label: 'All changes', title: '', draft: false, paths: null };

const syncs = new Map<string, CheckoutSync>([['ACME-174/pr-acme-web-428', { state: 'behind', ahead: 0, behind: 2, uncommitted: false }]]);

function scopesOf(item: ItemDetail): FixtureScope[] {
  return item.key === 'ACME-174' ? [...ACME_174_SCOPES, ALL] : [ALL];
}

function scopeNamed(item: ItemDetail, id: string): FixtureScope {
  const scopes = scopesOf(item);
  return scopes.find((scope) => scope.id === id) ?? scopes[0] ?? ALL;
}

export function scopePaths(item: ItemDetail, id: string): string[] | null {
  return scopeNamed(item, id).paths;
}

function checkoutsOf(item: ItemDetail, scope: FixtureScope): ChangesView['checkouts'] {
  return changesOf(item).checkouts.map((checkout) => ({
    ...checkout,
    files: checkout.files.filter((file) => scope.paths === null || scope.paths.includes(file.path)),
  }));
}

export function fixtureChanges(item: ItemDetail, id: string, guideOf: (scope: string) => ReviewScopeView['guide']): ChangesView {
  const selected = scopeNamed(item, id);
  const scopes = scopesOf(item).map((scope): ReviewScopeView => {
    const files = checkoutsOf(item, scope).flatMap((checkout) => checkout.files);
    return {
      id: scope.id,
      kind: scope.paths === null ? 'all' : 'pull-request',
      label: scope.label,
      title: scope.title,
      url: scope.paths === null ? '' : `https://github.com/acme/acme-web/pull/${scope.label.split('#')[1] ?? ''}`,
      draft: scope.draft,
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0),
      sync: syncs.get(`${item.key}/${scope.id}`) ?? null,
      guide: guideOf(scope.id),
    };
  });
  return { scope: selected.id, scopes, checkouts: checkoutsOf(item, selected) };
}

export function syncFixture(item: ItemDetail, id: string): void {
  const key = `${item.key}/${id}`;
  if (syncs.has(key)) syncs.set(key, { state: 'same', ahead: 0, behind: 0, uncommitted: false });
}
