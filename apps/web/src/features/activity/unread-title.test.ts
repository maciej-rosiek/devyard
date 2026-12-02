import { describe, expect, it } from 'vite-plus/test';
import { titleWithUnread } from './unread-title.ts';

describe('unread title', () => {
  it('puts the count of unread notes before the name of the app, and none when all are read', () => {
    // given
    const counts = [0, 3, 120];

    // when
    const titles = counts.map(titleWithUnread);

    // then
    expect(titles).toEqual(['Devyard', '(3) Devyard', '(99+) Devyard']);
  });
});
