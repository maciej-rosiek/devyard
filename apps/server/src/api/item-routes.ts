import { Hono } from 'hono';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Item } from '../domain/work.ts';
import type { FactoryEvent } from '../domain/events.ts';
import type { BoardResponse, ItemCard, ItemDetail, MessageView, SourceStatusesResponse } from './contract.ts';
import {
  actionBody,
  archiveBody,
  bodyOf,
  createItemBody,
  messageBody,
  sourceStatusBody,
  sourceUpdateBody,
  splitBody,
  approveSplitBody,
  mergeBody,
  steerBody,
} from './bodies.ts';
import type { ApiDeps } from './deps.ts';
import { usableAttachments } from './attachment-routes.ts';
import { attachmentsOfMessage } from './attachment-views.ts';
import { fileResponse, mockFileResponse, stepFile } from './item-files.ts';
import { boardOf, itemCardOf, itemDetailOf } from './item-views.ts';
import { commandOutcome, notFound } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';
import { sourceAdapterFor } from '../sources/index.ts';

export function itemRoutes(deps: ApiDeps): Hono<TeamEnv> {
  const { store, bus, workflows, items, inspector, liveWork, attachments, worktrees, chats } = deps;
  const routes = new Hono<TeamEnv>();

  const itemOfPath = async (c: Context<TeamEnv>): Promise<Item> => {
    const key = c.req.param('key') ?? '';
    return (await store.work.itemByKey(c.get('team').id, key)) ?? notFound(`The item ${key}`);
  };

  const changed = async (c: Context<TeamEnv>, item: Item): Promise<Response> => {
    bus.publish(item.teamId);
    const card: ItemCard = await itemCardOf(deps, c.get('team'), item);
    return c.json(card);
  };

  routes.get('/board', async (c) => {
    const board: BoardResponse = await boardOf(deps, c.get('team'));
    return c.json(board);
  });

  routes.post('/items', async (c) => {
    const request = await bodyOf(c, createItemBody);
    const team = c.get('team');
    if (!(await workflows.workflowsOf(team)).some((workflow) => workflow.name === request.workflow)) {
      throw new HTTPException(400, { message: `The team has no workflow ${request.workflow}.` });
    }
    const files = await usableAttachments(c, deps, request.attachments, null);
    const item = await commandOutcome(items.create(team, c.get('user').id, request));
    await attachments.attachToItem(team, item, files, null);
    bus.publish(team.id);
    const card: ItemCard = await itemCardOf(deps, team, item);
    return c.json(card, 201);
  });

  routes.get('/items/:key', async (c) => {
    const detail: ItemDetail = await itemDetailOf(deps, c.get('team'), c.get('teamRef'), await itemOfPath(c), c.get('user'));
    return c.json(detail);
  });

  routes.get('/items/:key/live', async (c) => {
    const item = await itemOfPath(c);
    const running = liveWork.isWorkingOn(item.id) ? (await store.steps.steps(item.id)).findLast((step) => step.state === 'running') : undefined;
    if (!running) {
      throw new HTTPException(404, { message: 'No step runs for this item.' });
    }
    return c.json(await inspector.live(c.get('team'), item, running));
  });

  routes.get('/items/:key/files/:path{.+}', async (c) => {
    const item = await itemOfPath(c);
    const path = c.req.param('path');
    const mockFile = inspector.mockFile(item, path);
    if (mockFile) {
      return mockFileResponse(mockFile, c.req.header('range'));
    }
    const file =
      stepFile(await store.steps.steps(item.id), path) ??
      inspector.itemDocFile(c.get('team'), item, path) ??
      (await inspector.repositoryFile(item, path));
    return file ? fileResponse(file, c.req.header('range')) : notFound('The file');
  });

  routes.post('/items/:key/actions/:action', async (c) => {
    const item = await itemOfPath(c);
    const request = await bodyOf(c, actionBody);
    await usableAttachments(c, deps, request.attachments, item.id);
    await commandOutcome(items.act(c.get('team'), item, c.get('user').id, c.req.param('action'), request));
    return changed(c, (await store.work.item(item.id)) ?? item);
  });

  routes.post('/items/:key/messages', async (c) => {
    const item = await itemOfPath(c);
    const request = await bodyOf(c, messageBody);
    const attachmentIds = (await usableAttachments(c, deps, request.attachments, item.id)).map((attachment) => attachment.id);
    const user = c.get('user');
    const message = await commandOutcome(items.say(c.get('team'), item, user.id, request.text, attachmentIds));
    bus.publish(item.teamId);
    const linked = attachmentsOfMessage(c.get('teamRef'), await attachments.ofItem(item.id), message.id);
    const view: MessageView = {
      id: message.id,
      author: message.author,
      userName: user.name,
      body: message.body,
      steer: message.steer,
      attachments: linked,
      createdAt: message.createdAt,
    };
    return c.json(view, 201);
  });

  routes.post('/items/:key/steers', async (c) => {
    const item = await itemOfPath(c);
    const request = await bodyOf(c, steerBody);
    const attachmentIds = (await usableAttachments(c, deps, request.attachments, item.id)).map((attachment) => attachment.id);
    const user = c.get('user');
    const message = await commandOutcome(items.steer(c.get('team'), item, user.id, { text: request.text, mode: request.mode, attachmentIds }));
    bus.publish(item.teamId);
    const view: MessageView = {
      id: message.id,
      author: message.author,
      userName: user.name,
      body: message.body,
      steer: message.steer,
      attachments: attachmentsOfMessage(c.get('teamRef'), await attachments.ofItem(item.id), message.id),
      createdAt: message.createdAt,
    };
    return c.json(view, 201);
  });

  routes.post('/items/:key/steers/:message/cancel', async (c) => {
    const item = await itemOfPath(c);
    await commandOutcome(items.cancelSteer(c.get('team'), item, c.req.param('message')));
    bus.publish(item.teamId);
    return c.body(null, 204);
  });

  routes.post('/items/:key/stop', async (c) => {
    const item = await itemOfPath(c);
    if (!items.stopStep(c.get('team'), item)) {
      throw new HTTPException(409, { message: `No agent runs on ${item.key}.` });
    }
    bus.publish(item.teamId);
    return c.body(null, 204);
  });

  routes.post('/items/:key/archive', async (c) => {
    const item = await itemOfPath(c);
    const { kind, note, attachments: attachmentIds, sourceUpdate } = await bodyOf(c, archiveBody);
    await attachments.attachToItem(c.get('team'), item, await usableAttachments(c, deps, attachmentIds, item.id), null);
    const archived = { kind, note, at: new Date().toISOString(), phase: item.phase };
    const archivedItem = await store.work.changeItem(
      item.id,
      { archived },
      { type: 'item.archived', itemId: item.id, ...(sourceUpdate === undefined ? {} : { sourceUpdate }) },
    );
    await items.closeSession(c.get('team'), item);
    await worktrees.archived(c.get('team'), archivedItem);
    await chats.close(c.get('team'), item.key);
    return changed(c, archivedItem);
  });

  routes.get('/items/:key/source-statuses', async (c) => {
    const item = await itemOfPath(c);
    const source = item.source ? await store.intake.source(item.source.sourceId) : undefined;
    const adapter = source ? sourceAdapterFor(source.kind) : undefined;
    const statuses = source && adapter?.statuses ? await commandOutcome(adapter.statuses(source)) : [];
    const response: SourceStatusesResponse = { statuses };
    return c.json(response);
  });

  routes.post('/items/:key/source-status', async (c) => {
    const item = await itemOfPath(c);
    if (!item.source) {
      throw new HTTPException(400, { message: 'The item has no source issue.' });
    }
    const { status } = await bodyOf(c, sourceStatusBody);
    return changed(c, await store.work.changeItem(item.id, {}, { type: 'item.sourceStatusPicked', itemId: item.id, status }));
  });

  routes.post('/items/:key/source-update', async (c) => {
    const item = await itemOfPath(c);
    const pending = item.pendingSourceUpdate;
    if (pending === null) {
      throw new HTTPException(409, { message: 'The item asks for no update of its source issue.' });
    }
    const { apply } = await bodyOf(c, sourceUpdateBody);
    const event: FactoryEvent = apply
      ? { type: 'item.sourceUpdateApproved', itemId: item.id, status: pending.status, assignee: pending.assignee }
      : { type: 'item.changed', itemId: item.id };
    return changed(c, await store.work.changeItem(item.id, { pendingSourceUpdate: null }, event));
  });

  routes.post('/items/merge', async (c) => {
    const team = c.get('team');
    const { keys, into, comment } = await bodyOf(c, mergeBody);
    if (!keys.includes(into)) {
      throw new HTTPException(400, { message: 'The item that stays must be one of the merged items.' });
    }
    const chosen = await Promise.all(keys.map(async (key) => (await store.work.itemByKey(team.id, key)) ?? notFound(`The item ${key}`)));
    const target = chosen.find((item) => item.key === into) ?? notFound(`The item ${into}`);
    const merged = await commandOutcome(items.merge(team, chosen, target, c.get('user').id, comment));
    const archived = chosen.filter((item) => item.key !== into);
    await Promise.all(archived.flatMap((item) => [chats.close(team, item.key), items.closeSession(team, item)]));
    return changed(c, merged);
  });

  routes.post('/items/:key/split', async (c) => {
    const item = await itemOfPath(c);
    const { comment } = await bodyOf(c, splitBody);
    return changed(c, await commandOutcome(items.split(c.get('team'), item, c.get('user').id, comment)));
  });

  routes.post('/items/:key/split/approve', async (c) => {
    const item = await itemOfPath(c);
    const { children } = await bodyOf(c, approveSplitBody);
    return changed(c, await commandOutcome(items.approveSplit(c.get('team'), item, c.get('user').id, children)));
  });

  routes.post('/items/:key/split/discard', async (c) => {
    const item = await itemOfPath(c);
    return changed(c, await commandOutcome(items.discardSplit(c.get('team'), item)));
  });

  routes.post('/items/:key/restore', async (c) => {
    const item = await itemOfPath(c);
    const restored = await store.work.changeItem(item.id, { archived: null }, { type: 'item.changed', itemId: item.id });
    return changed(c, await worktrees.restore(c.get('team'), restored));
  });

  routes.post('/items/:key/worktree/remove', async (c) => {
    const item = await itemOfPath(c);
    if (item.archived === null) {
      throw new HTTPException(409, { message: 'Only the worktree of an archived item can be removed.' });
    }
    if (item.worktreeDir === '') {
      throw new HTTPException(409, { message: 'The item has no worktree.' });
    }
    return changed(c, await commandOutcome(worktrees.remove(c.get('team'), item)));
  });

  return routes;
}
