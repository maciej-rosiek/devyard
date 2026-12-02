import { describe, expect, it } from 'vite-plus/test';
import type { InboxEntry } from '../domain/work.ts';
import { ancestorOwnedByYouOf } from './entry-ancestry.ts';

type Entry = Pick<InboxEntry, 'sourceId' | 'externalId' | 'parentId' | 'owner' | 'group'>;

function entry(externalId: string, owner: Entry['owner'], parentId: string | null = null): Entry {
  return { sourceId: 'source-1', externalId, parentId, owner, group: null };
}

describe('ancestorOwnedByYouOf', () => {
  it('counts an unassigned task as mine only below a task that I own', () => {
    // given
    const mine = entry('A-1', 'you');
    const underMine = entry('A-2', 'none', 'A-2-parent');
    const myParentOfParent = entry('A-2-parent', 'none', 'A-1');
    const colleague = entry('B-1', 'other');
    const underColleague = entry('B-2', 'none', 'B-1');
    const topLevel = entry('C-1', 'none');
    const ancestorOwnedByYou = ancestorOwnedByYouOf([mine, underMine, myParentOfParent, colleague, underColleague, topLevel]);

    // when
    const results = [underMine, underColleague, topLevel].map(ancestorOwnedByYou);

    // then
    expect(results).toEqual([true, false, false]);
  });
});
