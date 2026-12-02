import type { Context, MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ROLES } from '../domain/tenancy.ts';
import type { Role, Team, User } from '../domain/tenancy.ts';
import type { Store } from '../ports/store.ts';
import type { TeamRef } from './contract.ts';
import { errorMessage } from '../shared/errors.ts';

export interface TeamEnv {
  Variables: { user: User; team: Team; teamRef: TeamRef; role: Role };
}

export function teamOfPath(store: Store): MiddlewareHandler<TeamEnv> {
  return async (c, next) => {
    const organization = c.req.param('org') ?? '';
    const slug = c.req.param('team') ?? '';
    const team = await store.tenancy.teamBySlug(organization, slug);
    const role = team ? await store.tenancy.roleIn(c.get('user').id, team) : undefined;
    if (!team || !role) {
      throw new HTTPException(404, { message: `Devyard has no team ${organization}/${slug} for you.` });
    }
    c.set('team', team);
    c.set('teamRef', { organization, team: slug });
    c.set('role', role);
    await next();
  };
}

export function requireRole(c: Context<TeamEnv>, least: Role): void {
  if (ROLES.indexOf(c.get('role')) > ROLES.indexOf(least)) {
    throw new HTTPException(403, { message: `This needs the role ${least} in the team.` });
  }
}

export function notFound(what: string): never {
  throw new HTTPException(404, { message: `${what} is not in this team.` });
}

export async function commandOutcome<T>(command: Promise<T>): Promise<T> {
  try {
    return await command;
  } catch (error) {
    if (error instanceof HTTPException) {
      throw error;
    }
    throw new HTTPException(409, { message: errorMessage(error), cause: error });
  }
}
