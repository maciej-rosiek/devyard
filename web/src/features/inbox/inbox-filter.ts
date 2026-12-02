import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { InboxEntryView } from '../../../../src/api/contract.ts';

const FILTER_KEY = 'devyard.inbox.filter';

export const OWNER_CHOICES = [
  { value: 'mine-or-unassigned', label: 'Mine, and unassigned under mine' },
  { value: 'mine', label: 'Mine' },
  { value: 'everyone', label: 'Everyone' },
] as const;

export type OwnerChoice = (typeof OWNER_CHOICES)[number]['value'];

const storedFilterSchema = z.object({
  owner: z.enum(['mine-or-unassigned', 'mine', 'everyone']).optional(),
  hiddenStatuses: z.array(z.string()).optional(),
  showFinishedParents: z.boolean().optional(),
});

type StoredFilter = z.infer<typeof storedFilterSchema>;

export interface InboxFilter {
  owner: OwnerChoice;
  hiddenStatuses: string[];
  showFinishedParents: boolean;
}

export interface FilteredEntries {
  entries: InboxEntryView[];
  dimmed: Set<string>;
  finishedParents: Set<string>;
}

function readStoredFilter(): StoredFilter {
  try {
    const parsed = storedFilterSchema.safeParse(JSON.parse(localStorage.getItem(FILTER_KEY) ?? '{}'));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

let storedFilter: StoredFilter = readStoredFilter();
const filterListeners = new Set<() => void>();

function subscribeToFilter(listener: () => void): () => void {
  filterListeners.add(listener);
  return () => filterListeners.delete(listener);
}

function writeStoredFilter(filter: StoredFilter): void {
  storedFilter = filter;
  filterListeners.forEach((listener) => listener());
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(filter));
  } catch {
    return;
  }
}

function filterOf(stored: StoredFilter, defaultHiddenStatuses: string[]): InboxFilter {
  return {
    owner: stored.owner ?? 'mine-or-unassigned',
    hiddenStatuses: stored.hiddenStatuses ?? defaultHiddenStatuses,
    showFinishedParents: stored.showFinishedParents ?? false,
  };
}

export function useInboxFilter(defaultHiddenStatuses: string[]) {
  const stored = useSyncExternalStore(subscribeToFilter, () => storedFilter);
  return {
    filter: filterOf(stored, defaultHiddenStatuses),
    isDefault: stored.owner === undefined && stored.hiddenStatuses === undefined && stored.showFinishedParents === undefined,
    change: (next: StoredFilter) => writeStoredFilter({ ...stored, ...next }),
    reset: () => writeStoredFilter({}),
  };
}

export function filterStatusOf(entry: InboxEntryView, byExternalId: Map<string, InboxEntryView>): string {
  if (entry.sourceStatus !== '' || entry.parentId === null) {
    return entry.sourceStatus;
  }
  return byExternalId.get(entry.parentId)?.sourceStatus ?? '';
}

function ownerPasses(entry: InboxEntryView, owner: OwnerChoice): boolean {
  if (entry.owner === null || owner === 'everyone') {
    return true;
  }
  return entry.owner === 'you' || (owner === 'mine-or-unassigned' && entry.owner === 'none' && entry.ancestorOwnedByYou);
}

function childrenOf(entries: InboxEntryView[]): Map<string, InboxEntryView[]> {
  const children = new Map<string, InboxEntryView[]>();
  for (const entry of entries) {
    if (entry.parentId !== null) {
      children.set(entry.parentId, [...(children.get(entry.parentId) ?? []), entry]);
    }
  }
  return children;
}

export function finishedParentsOf(entries: InboxEntryView[], hiddenStatuses: string[]): Set<string> {
  const children = childrenOf(entries);
  const byExternalId = new Map(entries.map((entry) => [entry.externalId, entry]));
  const finished = entries.filter((entry) => {
    const open = (children.get(entry.externalId) ?? []).filter((child) => child.state === 'new');
    return entry.acceptedChildren > 0 && open.every((child) => hiddenStatuses.includes(filterStatusOf(child, byExternalId)));
  });
  return new Set(finished.map((entry) => entry.id));
}

export function filterEntries(entries: InboxEntryView[], filter: InboxFilter): FilteredEntries {
  const byExternalId = new Map(entries.map((entry) => [entry.externalId, entry]));
  const finishedParents = finishedParentsOf(entries, filter.hiddenStatuses);
  const passes = (entry: InboxEntryView) =>
    ownerPasses(entry, filter.owner) &&
    !filter.hiddenStatuses.includes(filterStatusOf(entry, byExternalId)) &&
    (filter.showFinishedParents || !finishedParents.has(entry.id));
  const passing = new Set(entries.filter(passes).map((entry) => entry.id));
  const dimmed = new Set<string>();
  for (const entry of entries.filter((candidate) => passing.has(candidate.id))) {
    let parent = entry.parentId === null ? undefined : byExternalId.get(entry.parentId);
    while (parent && !passing.has(parent.id) && !dimmed.has(parent.id)) {
      dimmed.add(parent.id);
      parent = parent.parentId === null ? undefined : byExternalId.get(parent.parentId);
    }
  }
  return {
    entries: entries.filter((entry) => passing.has(entry.id) || dimmed.has(entry.id)),
    dimmed,
    finishedParents,
  };
}

export function statusCounts(entries: InboxEntryView[]): { status: string; count: number }[] {
  const byExternalId = new Map(entries.map((entry) => [entry.externalId, entry]));
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const status = filterStatusOf(entry, byExternalId);
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return [...counts].map(([status, count]) => ({ status, count }));
}

export function unreadCount(entries: InboxEntryView[], filter: InboxFilter): number {
  const { entries: shown, dimmed } = filterEntries(entries, filter);
  return shown.filter((entry) => !dimmed.has(entry.id) && entry.readAt === null).length;
}
