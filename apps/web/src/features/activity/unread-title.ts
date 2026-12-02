import { useEffect } from 'react';

const APP_TITLE = 'Devyard';

export function titleWithUnread(unread: number): string {
  return unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${APP_TITLE}` : APP_TITLE;
}

export function useUnreadTitle(unread: number): void {
  useEffect(() => {
    document.title = titleWithUnread(unread);
  }, [unread]);
}
