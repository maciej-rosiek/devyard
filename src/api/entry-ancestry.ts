import type { InboxEntry } from '../domain/work.ts';

type AncestryEntry = Pick<InboxEntry, 'sourceId' | 'externalId' | 'parentId' | 'owner' | 'group'>;

export function ancestorOwnedByYouOf(entries: AncestryEntry[]): (entry: AncestryEntry) => boolean {
  const byIssue = new Map(entries.map((entry) => [issueKey(entry.sourceId, entry.externalId), entry]));
  return (entry) => {
    if (entry.group?.owner === 'you') {
      return true;
    }
    const seen = new Set<string>();
    let parent = entry.parentId === null ? undefined : byIssue.get(issueKey(entry.sourceId, entry.parentId));
    while (parent && !seen.has(parent.externalId)) {
      if (parent.owner === 'you') {
        return true;
      }
      seen.add(parent.externalId);
      parent = parent.parentId === null ? undefined : byIssue.get(issueKey(parent.sourceId, parent.parentId));
    }
    return false;
  };
}

function issueKey(sourceId: string, externalId: string): string {
  return `${sourceId}\n${externalId}`;
}
