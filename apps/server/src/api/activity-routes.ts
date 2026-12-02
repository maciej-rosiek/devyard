import { Hono } from 'hono';
import { z } from 'zod';
import type { ReadableNotification } from '../domain/notifications.ts';
import type { Item } from '../domain/work.ts';
import type { Phase } from '../domain/workflow.ts';
import { bodyOf } from './bodies.ts';
import type { ActivityResponse, ReadActivityRequest } from './contract.ts';
import type { ApiDeps } from './deps.ts';
import type { TeamEnv } from './tenancy.ts';

const ACTIVITY_LIMIT = 50;

const readActivityBody: z.ZodType<ReadActivityRequest> = z.object({ itemKey: z.string().min(1).optional() });

async function itemsOf(deps: ApiDeps, notifications: ReadableNotification[]): Promise<Map<string, Item>> {
  const ids = [...new Set(notifications.map((notification) => notification.itemId))];
  const items = await Promise.all(ids.map((id) => deps.store.work.item(id)));
  return new Map(items.flatMap((item) => (item ? [[item.id, item]] : [])));
}

export function activityRoutes(deps: ApiDeps): Hono<TeamEnv> {
  const { store, bus } = deps;
  const routes = new Hono<TeamEnv>();

  routes.get('/activity', async (c) => {
    const team = c.get('team');
    const notifications = await store.notifications.notificationsFor(team.id, c.get('user').id, ACTIVITY_LIMIT);
    const items = await itemsOf(deps, notifications);
    const workflows = await deps.workflows.workflowsOf(team);
    const active = await store.work.items(team.id, { archived: false });
    const waitsForPerson = (item: Item, phase: Phase): boolean =>
      phase.id === item.phase && (phase.kind === 'person' || (phase.kind === 'interactive' && !deps.liveWork.isWorkingOn(item.id)));
    const waiting = active.filter((item) =>
      workflows.some((workflow) => workflow.name === item.workflow && workflow.phases.some((phase) => waitsForPerson(item, phase))),
    );
    const response: ActivityResponse = {
      unread: notifications.filter((notification) => !notification.read).length,
      waiting: waiting.length,
      notifications: notifications.flatMap((notification) => {
        const item = items.get(notification.itemId);
        return item
          ? [
              {
                id: notification.id,
                itemKey: item.key,
                itemTitle: item.title,
                kind: notification.kind,
                text: notification.text,
                read: notification.read,
                createdAt: notification.createdAt,
              },
            ]
          : [];
      }),
    };
    return c.json(response);
  });

  routes.post('/activity/read', async (c) => {
    const team = c.get('team');
    const user = c.get('user');
    const { itemKey } = await bodyOf(c, readActivityBody);
    const item = itemKey === undefined ? undefined : await store.work.itemByKey(team.id, itemKey);
    const notifications = await store.notifications.notificationsFor(team.id, user.id, ACTIVITY_LIMIT * 4);
    const unread = notifications.filter((notification) => !notification.read && (itemKey === undefined || notification.itemId === item?.id));
    await store.notifications.markRead(
      user.id,
      unread.map((notification) => notification.id),
    );
    if (unread.length > 0) {
      bus.publish(team.id);
    }
    return c.body(null, 204);
  });

  return routes;
}
