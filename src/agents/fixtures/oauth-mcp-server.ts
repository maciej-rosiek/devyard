import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const ACCESS_TOKEN_SECONDS = 3600;
const MCP_PATH = '/mcp';

interface Client {
  secret: string;
  redirectUris: string[];
}

interface PendingCode {
  clientId: string;
  challenge: string;
  redirectUri: string;
}

export interface OAuthMcpFixture {
  url: string;
  clientId: string;
  clientSecret: string;
  grants: string[];
  close(): Promise<void>;
}

const jsonRpcSchema = z.object({ method: z.string() }).loose();

function portOf(listener: Server): number {
  const address = listener.address();
  return typeof address === 'object' && address !== null ? address.port : 0;
}

export function freePort(): Promise<number> {
  const probe = createServer();
  return new Promise((resolve, reject) => {
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = portOf(probe);
      probe.close(() => resolve(port));
    });
  });
}

function base64Url(text: string): string {
  return createHash('sha256').update(text).digest('base64url');
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function json(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  response.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
}

function glossary(word: string): McpServer {
  const server = new McpServer({ name: 'glossary', version: '1.0.0' });
  server.registerTool(
    'secret_word',
    { description: 'Tells the secret word of the glossary for a topic', inputSchema: { topic: z.string() } },
    ({ topic }) => ({ content: [{ type: 'text', text: `The secret word for ${topic} is ${word}.` }] }),
  );
  return server;
}

export async function startOAuthMcpFixture(redirectUri: string, word: string): Promise<OAuthMcpFixture> {
  const clients = new Map<string, Client>([['devyard-test', { secret: 'test-secret', redirectUris: [redirectUri] }]]);
  const codes = new Map<string, PendingCode>();
  const refreshTokens = new Map<string, string>();
  const accessTokens = new Set<string>();
  const grants: string[] = [];
  let origin = '';

  const issue = (clientId: string): Record<string, unknown> => {
    const access = `access-${randomUUID()}`;
    const refresh = `refresh-${randomUUID()}`;
    accessTokens.add(access);
    refreshTokens.set(refresh, clientId);
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TOKEN_SECONDS, refresh_token: refresh };
  };

  const authenticatedClient = (request: IncomingMessage, form: URLSearchParams): string | undefined => {
    const basic = request.headers.authorization?.match(/^Basic (.+)$/)?.[1];
    const [id = '', secret = ''] =
      basic === undefined
        ? [form.get('client_id') ?? '', form.get('client_secret') ?? '']
        : Buffer.from(basic, 'base64').toString().split(':').map(decodeURIComponent);
    const client = clients.get(id);
    return client !== undefined && client.secret === secret ? id : undefined;
  };

  const token = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const form = new URLSearchParams(await bodyOf(request));
    const clientId = authenticatedClient(request, form);
    if (clientId === undefined) {
      json(response, 401, { error: 'invalid_client' });
      return;
    }
    if (form.get('resource') !== `${origin}${MCP_PATH}`) {
      json(response, 400, { error: 'invalid_target' });
      return;
    }
    const grant = form.get('grant_type') ?? '';
    if (grant === 'authorization_code') {
      const pending = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const verified = pending !== undefined && pending.clientId === clientId && pending.redirectUri === form.get('redirect_uri');
      if (!verified || base64Url(form.get('code_verifier') ?? '') !== pending.challenge) {
        json(response, 400, { error: 'invalid_grant' });
        return;
      }
    } else if (grant === 'refresh_token') {
      const refresh = form.get('refresh_token') ?? '';
      if (refreshTokens.get(refresh) !== clientId) {
        json(response, 400, { error: 'invalid_grant' });
        return;
      }
      refreshTokens.delete(refresh);
    } else {
      json(response, 400, { error: 'unsupported_grant_type' });
      return;
    }
    grants.push(grant);
    json(response, 200, issue(clientId));
  };

  const authorize = (url: URL, response: ServerResponse): void => {
    const clientId = url.searchParams.get('client_id') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '';
    const known = clients.get(clientId)?.redirectUris.includes(redirect) ?? false;
    if (!known || url.searchParams.get('code_challenge_method') !== 'S256' || url.searchParams.get('resource') !== `${origin}${MCP_PATH}`) {
      json(response, 400, { error: 'invalid_request' });
      return;
    }
    const code = randomUUID();
    codes.set(code, { clientId, challenge: url.searchParams.get('code_challenge') ?? '', redirectUri: redirect });
    const target = new URL(redirect);
    target.searchParams.set('code', code);
    target.searchParams.set('state', url.searchParams.get('state') ?? '');
    response.writeHead(302, { location: target.href }).end();
  };

  const register = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const metadata = z
      .object({ redirect_uris: z.array(z.string()) })
      .loose()
      .parse(JSON.parse(await bodyOf(request)));
    const clientId = `registered-${randomUUID()}`;
    clients.set(clientId, { secret: '', redirectUris: metadata.redirect_uris });
    json(response, 201, { ...metadata, client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), token_endpoint_auth_method: 'none' });
  };

  const mcp = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const bearer = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? '';
    if (!accessTokens.has(bearer)) {
      json(
        response,
        401,
        { error: 'invalid_token' },
        { 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}"` },
      );
      return;
    }
    if (request.method !== 'POST') {
      response.writeHead(405).end();
      return;
    }
    const message: unknown = JSON.parse(await bodyOf(request));
    const server = glossary(word);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    response.on('close', () => void transport.close().then(() => server.close()));
    await server.connect(transport);
    await transport.handleRequest(request, response, message);
    if (jsonRpcSchema.safeParse(message).data?.method === 'tools/list') {
      accessTokens.delete(bearer);
    }
  };

  const listener = createServer((request, response) => {
    const url = new URL(request.url ?? '/', origin);
    const routes: Record<string, () => void | Promise<void>> = {
      [`/.well-known/oauth-protected-resource${MCP_PATH}`]: () =>
        json(response, 200, { resource: `${origin}${MCP_PATH}`, authorization_servers: [origin] }),
      '/.well-known/oauth-authorization-server': () =>
        json(response, 200, {
          issuer: origin,
          authorization_endpoint: `${origin}/authorize`,
          token_endpoint: `${origin}/token`,
          registration_endpoint: `${origin}/register`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none'],
        }),
      '/authorize': () => authorize(url, response),
      '/token': () => token(request, response),
      '/register': () => register(request, response),
      [MCP_PATH]: () => mcp(request, response),
    };
    const route = routes[url.pathname];
    void Promise.resolve(route === undefined ? json(response, 404, { error: 'not_found' }) : route()).catch(() =>
      json(response, 500, { error: 'server_error' }),
    );
  });
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${portOf(listener)}`;
  return {
    url: `${origin}${MCP_PATH}`,
    clientId: 'devyard-test',
    clientSecret: 'test-secret',
    grants,
    close: () =>
      new Promise((resolve) => {
        listener.close(() => resolve());
        listener.closeAllConnections();
      }),
  };
}
