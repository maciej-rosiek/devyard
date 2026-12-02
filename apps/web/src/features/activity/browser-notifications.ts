import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { ActivityResponse } from '@devyard/server/api/contract.ts';
import { useTeamRef } from '../../api/queries.ts';

const ENABLED_KEY = 'devyard.browserNotifications';

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'on';
  } catch {
    return false;
  }
}

function writeEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? 'on' : 'off');
  } catch {
    return;
  }
}

export function browserNotificationsAvailable(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function useBrowserNotificationSetting(): { enabled: boolean; toggle: () => void } {
  const [enabled, setEnabled] = useState(() => readEnabled() && browserNotificationsAvailable() && Notification.permission === 'granted');
  const toggle = () => {
    if (enabled) {
      writeEnabled(false);
      setEnabled(false);
      return;
    }
    void Notification.requestPermission().then((permission) => {
      const granted = permission === 'granted';
      writeEnabled(granted);
      setEnabled(granted);
    });
  };
  return { enabled, toggle };
}

export function newUnread(activity: ActivityResponse, seen: Set<string>): ActivityResponse['notifications'] {
  return activity.notifications.filter((notification) => !notification.read && !seen.has(notification.id));
}

export function useBrowserNotifications(activity: ActivityResponse | undefined): void {
  const team = useTeamRef();
  const navigate = useNavigate();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (activity === undefined) return;
    if (seen.current === null) {
      seen.current = new Set(activity.notifications.map((notification) => notification.id));
      return;
    }
    const fresh = newUnread(activity, seen.current);
    fresh.forEach((notification) => seen.current?.add(notification.id));
    const showing =
      browserNotificationsAvailable() && Notification.permission === 'granted' && readEnabled() && document.visibilityState === 'hidden';
    if (!showing) return;
    for (const notification of fresh) {
      const shown = new Notification(`${notification.itemKey} ${notification.text}`, { body: notification.itemTitle, tag: notification.id });
      shown.onclick = () => {
        window.focus();
        void navigate({ to: '/$org/$team/items/$key', params: { org: team.organization, team: team.team, key: notification.itemKey } });
        shown.close();
      };
    }
  }, [activity, navigate, team]);
}
