import { Popover } from '@base-ui/react/popover';
import { Link } from '@tanstack/react-router';
import { Bell, BellOff, CircleX, Hand, Hourglass } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ActivityView } from '@devyard/server/api/contract.ts';
import { useActivity, useTeamMutation, useTeamRef } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState } from '../../components/ui/field.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge } from '../../lib/format.ts';
import { useNow } from '../../lib/use-now.ts';
import { browserNotificationsAvailable, useBrowserNotificationSetting } from './browser-notifications.ts';

function NotificationIcon({ kind }: { kind: ActivityView['kind'] }) {
  if (kind === 'failed') {
    return <CircleX className="mt-0.5 size-4 shrink-0 text-danger" />;
  }
  return kind === 'stalled' ? (
    <Hourglass className="mt-0.5 size-4 shrink-0 text-warning" />
  ) : (
    <Hand className="mt-0.5 size-4 shrink-0 text-warning" />
  );
}

export function ActivityMenu() {
  const team = useTeamRef();
  const activity = useActivity().data;
  const now = useNow(30_000);
  const read = useTeamMutation('readActivity');
  const browser = useBrowserNotificationSetting();
  const [open, setOpen] = useState(false);
  const unread = activity?.unread ?? 0;
  const markRead = read.mutate;
  const marking = read.isPending;

  useEffect(() => {
    if (open && unread > 0 && !marking) {
      markRead({ params: {}, body: {} });
    }
  }, [open, unread, marking, markRead]);

  const waiting = activity?.waiting ?? 0;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={unread > 0 ? `Activity, ${unread} unread` : 'Activity'}
        className={cn(
          'relative flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground [&_svg]:size-4',
          open && 'bg-hover text-foreground',
        )}
      >
        <Bell />
        {unread > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 font-semibold text-white">
            {unread}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-50 outline-none" side="bottom" align="end" sideOffset={6}>
          <Popover.Popup className="flex max-h-[min(32rem,var(--available-height))] w-96 max-w-[calc(100vw-2rem)] origin-[var(--transform-origin)] flex-col rounded-lg border border-border bg-surface shadow-panel outline-none transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2.5">
              <Popover.Title className="text-[13px] font-semibold">Activity</Popover.Title>
              <Popover.Description className="text-xs text-muted-foreground">
                {waiting === 1 ? '1 item waits for you' : `${waiting} items wait for you`}
              </Popover.Description>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-1">
              {activity && activity.notifications.length === 0 ? (
                <EmptyState title="Nothing yet">Devyard notes here each item that waits for you.</EmptyState>
              ) : null}
              <ul className="flex flex-col">
                {(activity?.notifications ?? []).map((notification) => (
                  <li key={notification.id}>
                    <Link
                      to="/$org/$team/items/$key"
                      params={{ org: team.organization, team: team.team, key: notification.itemKey }}
                      onClick={() => setOpen(false)}
                      className={cn('flex items-start gap-2.5 rounded-md px-2 py-2 hover:bg-hover', notification.read ? 'text-muted-foreground' : '')}
                    >
                      <NotificationIcon kind={notification.kind} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px]">
                          <span className="font-mono text-[12px]">{notification.itemKey}</span> {notification.text}
                        </span>
                        <span className="block truncate text-xs text-faint-foreground">{notification.itemTitle}</span>
                      </span>
                      <span className="shrink-0 text-xs text-faint-foreground">{formatAge(notification.createdAt, now)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            {browserNotificationsAvailable() ? (
              <div className="border-t border-border p-2">
                <Button size="sm" variant="ghost" className="w-full justify-start" onClick={browser.toggle}>
                  {browser.enabled ? <BellOff /> : <Bell />}
                  {browser.enabled ? 'Turn off browser notifications' : 'Turn on browser notifications'}
                </Button>
              </div>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
