export const NOTIFICATION_KINDS = ['waiting', 'failed', 'stalled'] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface Notification {
  id: string;
  teamId: string;
  itemId: string;
  eventId: number;
  kind: NotificationKind;
  text: string;
  createdAt: string;
}

export interface ReadableNotification extends Notification {
  read: boolean;
}
