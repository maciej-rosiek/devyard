import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import type { OAuthClientProvider, OAuthDiscoveryState } from '@modelcontextprotocol/sdk/client/auth.js';
import type { OAuthClientInformationMixed, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import { z } from 'zod';
import type { HttpMcpServer, McpOAuth, OAuthMcpServer } from '../../domain/agent-tools.ts';
import type { ProviderLogin, ProviderLoginStore } from '../../credentials/index.ts';
import { tokenSource } from './provider-token.ts';
import type { TokenSource } from './provider-token.ts';

const CLIENT_NAME = 'Devyard';
const EXPIRY_MARGIN_MS = 60_000;
const SECOND_MS = 1000;
const NO_EXPIRY = Number.MAX_SAFE_INTEGER;

const storedClientSchema = z.object({ client_id: z.string(), client_secret: z.string().optional(), issuer: z.string().optional() });

const mcpLoginSchema = z.object({
  type: z.literal('oauth'),
  access: z.string(),
  refresh: z.string(),
  expires: z.number(),
  issuer: z.string().optional(),
  client: storedClientSchema.optional(),
});

type McpLogin = z.infer<typeof mcpLoginSchema>;

export interface OAuthSession {
  tokens: OAuthTokens | undefined;
  registeredClient: OAuthClientInformationMixed | undefined;
  codeVerifier: string;
  state: string;
  discovery: OAuthDiscoveryState | undefined;
}

function callbackUrlOf(oauth: McpOAuth): string {
  return `http://localhost:${oauth.callbackPort}/callback`;
}

function loginCommandOf(server: HttpMcpServer): string {
  return `bin/devyard login mcp:${server.name}`;
}

export async function clientSecretOf(server: OAuthMcpServer): Promise<string | undefined> {
  return server.oauth.clientSecret.kind === 'none'
    ? undefined
    : tokenSource(server.oauth.clientSecret, `the OAuth app of the MCP server ${server.name}`).current();
}

export function oauthProvider(
  server: OAuthMcpServer,
  clientSecret: string | undefined,
  session: OAuthSession,
  redirect: (authorizationUrl: URL) => void | Promise<void>,
): OAuthClientProvider {
  const { clientId, scope } = server.oauth;
  const configuredClient = clientId === '' ? undefined : { client_id: clientId, client_secret: clientSecret };
  return {
    redirectUrl: callbackUrlOf(server.oauth),
    clientMetadata: {
      client_name: CLIENT_NAME,
      redirect_uris: [callbackUrlOf(server.oauth)],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      ...(scope === '' ? {} : { scope }),
    },
    state: () => session.state,
    clientInformation: () => configuredClient ?? session.registeredClient,
    saveClientInformation: (client) => {
      if (configuredClient === undefined) {
        session.registeredClient = client;
      }
    },
    tokens: () => session.tokens,
    saveTokens: (tokens) => {
      session.tokens = tokens;
    },
    redirectToAuthorization: redirect,
    saveCodeVerifier: (codeVerifier) => {
      session.codeVerifier = codeVerifier;
    },
    codeVerifier: () => session.codeVerifier,
    saveDiscoveryState: (discovery) => {
      session.discovery = discovery;
    },
    discoveryState: () => session.discovery,
    invalidateCredentials: (what) => {
      if (what === 'all' || what === 'tokens') {
        session.tokens = undefined;
      }
      if (what === 'all' || what === 'client') {
        session.registeredClient = undefined;
      }
    },
  };
}

export function loginOf(session: OAuthSession, now: number): ProviderLogin {
  const { tokens, registeredClient } = session;
  if (tokens === undefined) {
    throw new Error('the authorization server gave no tokens');
  }
  return {
    type: 'oauth',
    access: tokens.access_token,
    refresh: tokens.refresh_token ?? '',
    expires: tokens.expires_in === undefined ? NO_EXPIRY : now + tokens.expires_in * SECOND_MS,
    ...(tokens.issuer === undefined ? {} : { issuer: tokens.issuer }),
    ...(registeredClient === undefined
      ? {}
      : { client: { client_id: registeredClient.client_id, client_secret: registeredClient.client_secret, issuer: registeredClient.issuer } }),
  };
}

function storedLogin(login: ProviderLogin | undefined): McpLogin | undefined {
  const parsed = mcpLoginSchema.safeParse(login);
  return parsed.success ? parsed.data : undefined;
}

function sessionOf(login: McpLogin, now: number): OAuthSession {
  return {
    tokens: {
      access_token: login.access,
      token_type: 'Bearer',
      ...(login.refresh === '' ? {} : { refresh_token: login.refresh }),
      ...(login.expires === NO_EXPIRY ? {} : { expires_in: Math.max(0, Math.floor((login.expires - now) / SECOND_MS)) }),
      ...(login.issuer === undefined ? {} : { issuer: login.issuer }),
    },
    registeredClient: login.client,
    codeVerifier: '',
    state: '',
    discovery: undefined,
  };
}

export function oauthTokenSource(
  server: OAuthMcpServer,
  key: string,
  store: ProviderLoginStore | undefined,
  now: () => number = Date.now,
): TokenSource {
  const noLogin = new Error(`there is no login to it for the developer of this run. Run ${loginCommandOf(server)}, or Log in in the settings dialog`);
  let used: string | undefined;
  const loginNow = async (): Promise<McpLogin> => {
    const login = storedLogin(await store?.read(key));
    if (login === undefined) {
      throw noLogin;
    }
    return login;
  };
  const refreshed = async (): Promise<string> => {
    if (store === undefined) {
      throw noLogin;
    }
    const failed = used;
    const changed = await store.modify(key, async (current) => {
      const login = storedLogin(current);
      if (login === undefined) {
        throw noLogin;
      }
      if (login.access !== failed && login.expires - EXPIRY_MARGIN_MS > now()) {
        return undefined;
      }
      const session = sessionOf(login, now());
      const provider = oauthProvider(server, await clientSecretOf(server), session, () => {
        throw new Error(`its login cannot be refreshed any more. Run ${loginCommandOf(server)} again`);
      });
      await auth(provider, { serverUrl: server.url, ...(server.oauth.scope === '' ? {} : { scope: server.oauth.scope }) });
      return loginOf(session, now());
    });
    used = storedLogin(changed)?.access;
    if (used === undefined) {
      throw noLogin;
    }
    return used;
  };
  return {
    current: async () => {
      const login = await loginNow();
      used = login.access;
      return login.expires - EXPIRY_MARGIN_MS > now() || login.refresh === '' ? login.access : refreshed();
    },
    renewed: refreshed,
  };
}
