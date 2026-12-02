import type { IssueGroup, Source } from '../domain/work.ts';
import type { InboxLane } from './contract.ts';

interface LanedEntry {
  sourceId: string;
  group: IssueGroup | null;
  sourceStatus: string;
}

const SOURCE_LANE_PREFIX = 'source:';

export function hasGroups(entries: LanedEntry[]): boolean {
  return entries.some((entry) => entry.group !== null);
}

export function laneIdOf(entry: LanedEntry, byGroup: boolean): string {
  if (!byGroup) {
    return entry.sourceStatus;
  }
  return entry.group?.key ?? `${SOURCE_LANE_PREFIX}${entry.sourceId}`;
}

export function groupLanes(entries: LanedEntry[], sources: Pick<Source, 'id' | 'name'>[]): InboxLane[] {
  const sourceRank = (sourceId: string) => {
    const index = sources.findIndex((source) => source.id === sourceId);
    return index < 0 ? sources.length : index;
  };
  const lanes = new Map<string, InboxLane & { sourceRank: number; rank: number }>();
  for (const entry of entries) {
    const id = laneIdOf(entry, true);
    if (lanes.has(id)) {
      continue;
    }
    const lane = entry.group
      ? { id, title: entry.group.title, url: entry.group.url, open: entry.group.open, rank: entry.group.rank }
      : { id, title: sources.find((source) => source.id === entry.sourceId)?.name ?? 'Other', url: '', open: true, rank: Number.MAX_SAFE_INTEGER };
    lanes.set(id, { ...lane, sourceRank: sourceRank(entry.sourceId) });
  }
  return [...lanes.values()]
    .toSorted((first, second) => first.sourceRank - second.sourceRank || first.rank - second.rank)
    .map(({ id, title, url, open }) => ({ id, title, url, open }));
}
