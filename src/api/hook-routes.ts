import { Hono } from 'hono';
import { webhookBodySchema } from '../triggers/index.ts';
import type { ApiDeps } from './deps.ts';

const SECRET_HEADER = 'x-devyard-secret';

export function hookRoutes(deps: Pick<ApiDeps, 'store' | 'triggers' | 'bus'>): Hono {
  const routes = new Hono();

  routes.post('/:org/:team/:trigger', async (c) => {
    const team = await deps.store.tenancy.teamBySlug(c.req.param('org'), c.req.param('team'));
    if (!team) {
      return c.json({ error: 'The trigger does not exist.' }, 404);
    }
    const json: unknown = await c.req.json().catch(() => undefined);
    const body = webhookBodySchema.safeParse(json);
    if (!body.success) {
      return c.json({ error: 'The body must be a JSON object.' }, 400);
    }
    const outcome = await deps.triggers.receive(team, c.req.param('trigger'), c.req.header(SECRET_HEADER) ?? '', body.data);
    switch (outcome.kind) {
      case 'not-found':
        return c.json({ error: 'The trigger does not exist.' }, 404);
      case 'unauthorized':
        return c.json({ error: 'The secret does not match.' }, 401);
      case 'ignored':
        return c.json({ outcome: 'ignored' }, 202);
      case 'duplicate':
        return c.json({ outcome: 'duplicate', item: outcome.itemKey }, 200);
      case 'created':
        deps.bus.publish(team.id);
        return c.json({ outcome: 'created', item: outcome.itemKey }, 201);
    }
  });

  return routes;
}
