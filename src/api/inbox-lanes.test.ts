import { describe, expect, it } from 'vite-plus/test';
import { groupLanes, laneIdOf } from './inbox-lanes.ts';

describe('inbox lanes', () => {
  it('orders the lanes by the sources, then by the rank of each group, and gives a source without groups its own lane', () => {
    // given
    const sources = [
      { id: 'goals', name: 'Goals' },
      { id: 'board', name: 'Board' },
      { id: 'manual', name: 'Manual' },
    ];
    const board = (key: string, rank: number) => ({ key, title: key, url: '', open: true, rank });
    const entries = [
      { sourceId: 'manual', group: null, sourceStatus: '' },
      { sourceId: 'board', group: board('Features', 1), sourceStatus: 'Open' },
      { sourceId: 'goals', group: board('Checkout', 0), sourceStatus: 'Open' },
      { sourceId: 'board', group: board('Bugs', 0), sourceStatus: 'Open' },
    ];

    // when
    const lanes = groupLanes(entries, sources);

    // then
    expect(lanes.map((lane) => lane.title)).toEqual(['Checkout', 'Bugs', 'Features', 'Manual']);
    expect(laneIdOf(entries[0] ?? { sourceId: '', group: null, sourceStatus: '' }, true)).toBe('source:manual');
  });
});
