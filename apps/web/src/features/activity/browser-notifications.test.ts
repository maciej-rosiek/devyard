import { describe, expect, it } from 'vite-plus/test';
import type { ActivityResponse } from '@devyard/server/api/contract.ts';
import type { NotificationKind } from '@devyard/server/domain/notifications.ts';
import { newUnread } from './browser-notifications.ts';

const WAITING: NotificationKind = 'waiting';

describe('browser notifications', () => {
  it('shows only the unread activity that the page has not seen yet', () => {
    // given
    const entry = (id: string, read: boolean) => ({
      id,
      itemKey: `ACME-${id}`,
      itemTitle: '',
      kind: WAITING,
      text: 'is ready for code review',
      read,
      createdAt: '',
    });
    const activity: ActivityResponse = { unread: 2, waiting: 2, notifications: [entry('3', false), entry('2', false), entry('1', true)] };

    // when
    const fresh = newUnread(activity, new Set(['2']));

    // then
    expect(fresh.map((notification) => notification.id)).toEqual(['3']);
  });
});
