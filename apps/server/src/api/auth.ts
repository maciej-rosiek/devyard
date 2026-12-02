import type { MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { User } from '../domain/tenancy.ts';
import type { MeResponse } from './contract.ts';

type AuthMode = MeResponse['authMode'];

export interface Authenticator {
  mode: AuthMode;
  authenticate(request: Request): Promise<User | undefined>;
}

export const LOCAL_USER: User = { id: 'local', email: 'local@devyard', name: 'local' };

export const localAuthenticator: Authenticator = {
  mode: 'off',
  authenticate: async () => LOCAL_USER,
};

export function authenticatorOf(setting: string | undefined): Authenticator {
  if (setting === undefined || setting === '' || setting === 'off') {
    return localAuthenticator;
  }
  throw new Error(`DEVYARD_AUTH=${setting} is not supported yet. Leave it unset or set it to off`);
}

export interface UserEnv {
  Variables: { user: User };
}

export function authenticated(authenticator: Authenticator): MiddlewareHandler<UserEnv> {
  return async (c, next) => {
    const user = await authenticator.authenticate(c.req.raw);
    if (!user) {
      throw new HTTPException(401, { message: 'Sign in to use Devyard.' });
    }
    c.set('user', user);
    await next();
  };
}
