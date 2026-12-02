import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { activityRoutes } from './activity-routes.ts';
import { authenticated } from './auth.ts';
import type { UserEnv } from './auth.ts';
import type { MeResponse } from './contract.ts';
import type { ApiDeps } from './deps.ts';
import { hookRoutes } from './hook-routes.ts';
import { intakeRoutes } from './intake-routes.ts';
import { attachmentRoutes } from './attachment-routes.ts';
import { itemRoutes } from './item-routes.ts';
import { conversationRoutes } from './conversation-routes.ts';
import { reviewRoutes } from './review-routes.ts';
import { serverEvents } from './server-events.ts';
import { teamOfPath } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';
import { promptRoutes } from './prompt-routes.ts';
import { scoreRoutes } from './score-routes.ts';
import { teamRoutes } from './team-routes.ts';

const TEAM_PATH = '/api/orgs/:org/teams/:team';

export function createApi(deps: ApiDeps): Hono<UserEnv> {
  const { store, bus, authenticator } = deps;
  const api = new Hono<UserEnv>();

  api.onError((error, c) => {
    if (error instanceof HTTPException) {
      return c.json({ error: error.message }, error.status);
    }
    console.error(`api: ${c.req.method} ${c.req.path}:`, error);
    return c.json({ error: error.message }, 500);
  });

  api.route('/api/hooks', hookRoutes(deps));

  api.use('/api/*', authenticated(authenticator));

  api.get('/api/me', async (c) => {
    const user = c.get('user');
    const [organizations, teams] = await Promise.all([store.tenancy.organizationsOf(user.id), store.tenancy.teamsOf(user.id)]);
    const memberships = await Promise.all(
      teams.map(async (team) => {
        const organization = organizations.find((candidate) => candidate.id === team.organizationId);
        const role = await store.tenancy.roleIn(user.id, team);
        return organization && role
          ? [{ organization: organization.slug, organizationName: organization.name, team: team.slug, teamName: team.name, role }]
          : [];
      }),
    );
    const me: MeResponse = { user, authMode: authenticator.mode, teams: memberships.flat() };
    return c.json(me);
  });

  api.get('/api/events', (c) => serverEvents(store, bus, c));

  const team = new Hono<TeamEnv>();
  team.use('*', teamOfPath(store));
  team.route('/', itemRoutes(deps));
  team.route('/', conversationRoutes(deps));
  team.route('/', reviewRoutes(deps));
  team.route('/', attachmentRoutes(deps));
  team.route('/', intakeRoutes(deps));
  team.route('/', teamRoutes(deps));
  team.route('/', promptRoutes(deps));
  team.route('/', scoreRoutes(deps));
  team.route('/', activityRoutes(deps));
  api.route(TEAM_PATH, team);

  api.all('/api/*', (c) => c.json({ error: 'The API has no such route.' }, 404));

  return api;
}
