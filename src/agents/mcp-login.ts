import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { mcpLoginKey } from '../domain/agent-tools.ts';
import type { OAuthMcpServer } from '../domain/agent-tools.ts';
import type { ProviderLoginState } from '../domain/providers.ts';
import { fileLoginStore, providerLoginNames } from '../credentials/index.ts';
import type { LoginScope } from '../credentials/index.ts';
import { errorMessage } from '../shared/errors.ts';
import { clientSecretOf, loginOf, oauthProvider } from './pi-worker/mcp-oauth.ts';
import type { OAuthSession } from './pi-worker/mcp-oauth.ts';
import { withVariables } from './pi-worker/mcp-servers.ts';

const LOGIN_TIMEOUT_MS = 10 * 60_000;
const CALLBACK_HOST = '127.0.0.1';
const CALLBACK_PATH = '/callback';
const STATE_BYTES = 24;

interface Callback {
  code: Promise<string>;
  close(): void;
}

export async function logInToMcpServer(
  declared: OAuthMcpServer,
  file: string,
  scope: LoginScope,
  openAuthorizationUrl: (url: string) => void,
): Promise<void> {
  const server = withVariables(declared);
  const session: OAuthSession = {
    tokens: undefined,
    registeredClient: undefined,
    codeVerifier: '',
    state: randomBytes(STATE_BYTES).toString('base64url'),
    discovery: undefined,
  };
  const callback = await listenForCallback(server.oauth.callbackPort, session.state);
  try {
    const provider = oauthProvider(server, await clientSecretOf(server), session, (url) => openAuthorizationUrl(url.href));
    const options = { serverUrl: server.url, ...(server.oauth.scope === '' ? {} : { scope: server.oauth.scope }) };
    if ((await auth(provider, options)) === 'REDIRECT') {
      await auth(provider, { ...options, authorizationCode: await callback.code });
    }
    await fileLoginStore(file, scope).modify(mcpLoginKey(declared), async () => loginOf(session, Date.now()));
  } finally {
    callback.close();
  }
}

export function logOutOfMcpServer(server: OAuthMcpServer, file: string, scope: LoginScope): Promise<void> {
  return fileLoginStore(file, scope).delete(mcpLoginKey(server));
}

async function listenForCallback(port: number, state: string): Promise<Callback> {
  let answer: { resolve: (code: string) => void; reject: (error: Error) => void } | undefined;
  const code = new Promise<string>((resolve, reject) => {
    answer = { resolve, reject };
  });
  code.catch(() => undefined);
  const listener = createServer((request, response) => {
    const url = new URL(request.url ?? '/', `http://${CALLBACK_HOST}`);
    const reply = (status: number, text: string): void => {
      response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(`Devyard: ${text}\n`);
    };
    if (url.pathname !== CALLBACK_PATH) {
      reply(404, 'this address only takes the answer of a login.');
      return;
    }
    if (url.searchParams.get('state') !== state) {
      reply(400, 'this answer belongs to another login.');
      return;
    }
    const authorizationCode = url.searchParams.get('code');
    if (authorizationCode === null) {
      const reason = url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? 'it sent no code';
      reply(400, `the login failed: ${reason}`);
      answer?.reject(new Error(`the authorization server refused the login: ${reason}`));
      return;
    }
    reply(200, 'you are logged in. You can close this tab.');
    answer?.resolve(authorizationCode);
  });
  await new Promise<void>((resolve, reject) => {
    listener.once('error', (error) =>
      reject(
        new Error(
          `Devyard cannot take the answer of the login on port ${port}: ${errorMessage(error)}. Another login may run, or set oauth.callbackPort of the server`,
        ),
      ),
    );
    listener.listen(port, CALLBACK_HOST, resolve);
  });
  const timeout = setTimeout(() => answer?.reject(new Error('the login was not confirmed within 10 minutes')), LOGIN_TIMEOUT_MS);
  return {
    code,
    close: () => {
      clearTimeout(timeout);
      listener.close();
      listener.closeAllConnections();
    },
  };
}

export interface McpLoginSessions {
  start(server: OAuthMcpServer, developerId: string): Promise<ProviderLoginState>;
  stateOf(server: OAuthMcpServer, developerId: string): ProviderLoginState;
  isLoggedIn(server: OAuthMcpServer, developerId: string): boolean;
}

const NO_LOGIN: ProviderLoginState = { state: 'none' };

export function mcpLoginSessions(loginsFile: string): McpLoginSessions {
  const states = new Map<string, ProviderLoginState>();
  const keyOf = (server: OAuthMcpServer, developerId: string): string => `${mcpLoginKey(server)} ${developerId}`;
  return {
    stateOf: (server, developerId) => states.get(keyOf(server, developerId)) ?? NO_LOGIN,
    isLoggedIn: (server, developerId) => providerLoginNames(loginsFile, { developer: developerId, withDefault: true }).includes(mcpLoginKey(server)),
    start(server, developerId) {
      const key = keyOf(server, developerId);
      const current = states.get(key);
      if (current?.state === 'waiting') {
        return Promise.resolve(current);
      }
      return new Promise((resolve) => {
        const settle = (state: ProviderLoginState): void => {
          states.set(key, state);
          resolve(state);
        };
        logInToMcpServer(server, loginsFile, { developer: developerId, withDefault: false }, (url) => settle({ state: 'waiting', url, code: '' }))
          .then(() => settle({ state: 'done' }))
          .catch((error: unknown) => settle({ state: 'failed', error: errorMessage(error) }));
      });
    },
  };
}
