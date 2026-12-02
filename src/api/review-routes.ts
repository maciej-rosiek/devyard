import { Hono } from 'hono';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ReviewScope } from '../domain/review-scopes.ts';
import type { Item } from '../domain/work.ts';
import { errorMessage } from '../shared/errors.ts';
import { bodyOf, scopeBody } from './bodies.ts';
import type { ChangesView, ReviewGuideView, ReviewScopeView, SyncResponse } from './contract.ts';
import type { ApiDeps } from './deps.ts';
import { commandOutcome, notFound } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

type ReviewDeps = Pick<ApiDeps, 'store' | 'bus' | 'inspector' | 'reviewGuides' | 'worktrees'>;

export function reviewRoutes(deps: ReviewDeps): Hono<TeamEnv> {
  const { store, bus, inspector, reviewGuides, worktrees } = deps;
  const routes = new Hono<TeamEnv>();

  const itemOfPath = async (c: Context<TeamEnv>): Promise<Item> => {
    const key = c.req.param('key') ?? '';
    return (await store.work.itemByKey(c.get('team').id, key)) ?? notFound(`The item ${key}`);
  };

  const scopeOf = async (c: Context<TeamEnv>, item: Item, id: string): Promise<{ scopes: ReviewScope[]; scope: ReviewScope }> => {
    const scopes = await inspector.scopes(c.get('team'), item);
    const scope = scopes.find((candidate) => candidate.id === id) ?? (id === '' ? scopes[0] : undefined);
    if (!scope) {
      throw new HTTPException(404, { message: `${item.key} has no review ${id}.` });
    }
    return { scopes, scope };
  };

  const scopeView = async (c: Context<TeamEnv>, item: Item, scope: ReviewScope): Promise<ReviewScopeView> => {
    const [checkouts, guide] = await Promise.all([inspector.changes(item, scope), reviewGuides.status(c.get('team'), item, scope.id)]);
    const files = checkouts.flatMap((checkout) => checkout.files);
    return {
      id: scope.id,
      kind: scope.kind,
      label: scope.label,
      title: scope.title,
      url: scope.url,
      draft: scope.draft,
      sync: scope.sync,
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0),
      guide,
    };
  };

  routes.get('/items/:key/changes', async (c) => {
    const item = await itemOfPath(c);
    const { scopes, scope } = await scopeOf(c, item, c.req.query('scope') ?? '');
    const views = await Promise.all(scopes.map((candidate) => scopeView(c, item, candidate)));
    const shown = views.filter((view) => view.kind === 'pull-request' || view.files > 0 || view.id === scope.id);
    const changes: ChangesView = { scope: scope.id, scopes: shown, checkouts: await inspector.changes(item, scope) };
    return c.json(changes);
  });

  routes.get('/items/:key/diff', async (c) => {
    const item = await itemOfPath(c);
    const { scope } = await scopeOf(c, item, c.req.query('scope') ?? '');
    const diff = await inspector.diff(item, scope, c.req.query('repository') ?? '', c.req.query('path') ?? '').catch((error: unknown) => {
      throw new HTTPException(404, { message: errorMessage(error) });
    });
    return c.text(diff);
  });

  routes.get('/items/:key/guide', async (c) => {
    const item = await itemOfPath(c);
    const { scope } = await scopeOf(c, item, c.req.query('scope') ?? '');
    const guide: ReviewGuideView = await reviewGuides.view(c.get('team'), item, scope.id);
    return c.json(guide);
  });

  routes.post('/items/:key/guide', async (c) => {
    const item = await itemOfPath(c);
    const { scope } = await scopeOf(c, item, (await bodyOf(c, scopeBody)).scope);
    const guide: ReviewGuideView = await commandOutcome(reviewGuides.request(c.get('team'), item, scope.id));
    bus.publish(item.teamId);
    return c.json(guide, 202);
  });

  routes.post('/items/:key/sync', async (c) => {
    const item = await itemOfPath(c);
    const { scope } = await bodyOf(c, scopeBody);
    const response: SyncResponse = { message: await commandOutcome(worktrees.sync(c.get('team'), item, scope)) };
    await store.appendEvent(item.teamId, { type: 'item.changed', itemId: item.id });
    bus.publish(item.teamId);
    return c.json(response);
  });

  return routes;
}
