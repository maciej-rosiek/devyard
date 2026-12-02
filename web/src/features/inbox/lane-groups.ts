import type { InboxEntryView, InboxLane } from '../../../../src/api/contract.ts';

export interface EntryNode {
  entry: InboxEntryView;
  children: EntryNode[];
}

export interface LaneGroup {
  id: string;
  title: string;
  url: string;
  openByDefault: boolean;
  roots: EntryNode[];
  count: number;
}

function sameLane(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

export function lanesAreGroups(entries: InboxEntryView[]): boolean {
  return entries.some((entry) => entry.group !== null);
}

function entryTree(entries: InboxEntryView[]): EntryNode[] {
  const nodes = new Map<string, EntryNode>(entries.map((entry) => [entry.externalId, { entry, children: [] }]));
  const roots: EntryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.entry.parentId === null ? undefined : nodes.get(node.entry.parentId);
    if (parent && parent !== node) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export function laneGroups(entries: InboxEntryView[], lanes: InboxLane[]): LaneGroup[] {
  const byGroup = lanesAreGroups(entries);
  const entriesOfLane = new Map<string, InboxEntryView[]>();
  for (const entry of entries) {
    entriesOfLane.set(entry.laneId, [...(entriesOfLane.get(entry.laneId) ?? []), entry]);
  }
  const laneOf = (id: string) => lanes.findIndex((lane) => sameLane(lane.id, id));
  const rank = (id: string) => (laneOf(id) < 0 ? lanes.length : laneOf(id));
  const fallbackTitle = byGroup ? 'No group' : 'No status';
  return [...entriesOfLane]
    .toSorted(([first], [second]) => rank(first) - rank(second))
    .map(([id, inLane]) => {
      const lane = lanes[laneOf(id)];
      return {
        id,
        title: lane?.title || id || fallbackTitle,
        url: lane?.url ?? '',
        openByDefault: lane?.open ?? false,
        roots: entryTree(inLane),
        count: inLane.length,
      };
    });
}
