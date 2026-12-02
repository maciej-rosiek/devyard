import { Hono } from 'hono';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Item } from '../domain/work.ts';
import { usableAttachments } from './attachment-routes.ts';
import { bodyOf, messageBody } from './bodies.ts';
import type { ConversationView } from './conversation-contract.ts';
import type { ApiDeps } from './deps.ts';
import { messageView } from './item-views.ts';
import { commandOutcome, notFound } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

type ConversationDeps = Pick<ApiDeps, 'store' | 'bus' | 'items' | 'inspector' | 'attachments'>;

export function conversationRoutes(deps: ConversationDeps): Hono<TeamEnv> {
  const { store, bus, items, inspector, attachments } = deps;
  const routes = new Hono<TeamEnv>();

  const itemOfPath = async (c: Context<TeamEnv>): Promise<Item> => {
    const key = c.req.param('key') ?? '';
    return (await store.work.itemByKey(c.get('team').id, key)) ?? notFound(`The item ${key}`);
  };

  const viewOf = async (c: Context<TeamEnv>, item: Item): Promise<ConversationView> => {
    const team = c.get('team');
    const live = await items.conversation(team, item);
    if (live === null) {
      throw new HTTPException(404, { message: `${item.key} is in no interactive phase.` });
    }
    const [messages, files] = await Promise.all([store.work.messages(item.id), attachments.ofItem(item.id)]);
    const running = live.running;
    return {
      phase: live.phase,
      worktreeDir: item.worktreeDir,
      messages: messages
        .filter((message) => message.createdAt >= live.since)
        .map((message) => messageView(c.get('teamRef'), files, c.get('user'), message)),
      turn:
        running === null
          ? null
          : {
              stepName: running.name,
              startedAt: running.startedAt,
              answer: live.answer,
              activity: (await inspector.live(team, item, running)).activity,
            },
      queued: live.queued,
    };
  };

  routes.get('/items/:key/conversation', async (c) => c.json(await viewOf(c, await itemOfPath(c))));

  routes.post('/items/:key/conversation', async (c) => {
    const item = await itemOfPath(c);
    const request = await bodyOf(c, messageBody);
    const attachmentIds = (await usableAttachments(c, deps, request.attachments, item.id)).map((attachment) => attachment.id);
    await commandOutcome(items.talk(c.get('team'), item, c.get('user').id, request.text, attachmentIds));
    bus.publish(item.teamId);
    return c.json(await viewOf(c, item));
  });

  routes.post('/items/:key/conversation/stop', async (c) => {
    const item = await itemOfPath(c);
    if (!(await commandOutcome(items.stopTurn(c.get('team'), item)))) {
      throw new HTTPException(409, { message: `No turn runs on ${item.key}.` });
    }
    bus.publish(item.teamId);
    return c.json(await viewOf(c, item));
  });

  return routes;
}
