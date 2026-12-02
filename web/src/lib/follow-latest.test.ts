import { describe, expect, it } from 'vite-plus/test';
import { isNearBottom } from './follow-latest.ts';

describe('follow the latest', () => {
  it('follows at the bottom and stops when the person scrolls up', () => {
    // given
    const list = { scrollHeight: 2000, clientHeight: 600 };

    // when
    const followed = [isNearBottom({ ...list, scrollTop: 1400 }), isNearBottom({ ...list, scrollTop: 900 })];

    // then
    expect(followed).toEqual([true, false]);
  });
});
