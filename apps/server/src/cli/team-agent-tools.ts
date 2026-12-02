import { z } from 'zod';
import { DEFAULT_MCP_CALLBACK_PORT } from '../domain/agent-tools.ts';
import type { McpOAuth, McpServer } from '../domain/agent-tools.ts';
import { DEFAULT_TOKEN_REFRESH_MINUTES } from '../domain/providers.ts';
import type { ProviderToken } from '../domain/providers.ts';
import { tokenOf, tokenSchema } from './team-providers.ts';

const variableName = z.string().regex(/^[A-Z_][A-Z0-9_]*$/, 'use the name of an environment variable');

const common = {
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'use lower case letters, digits and dashes'),
  token: tokenSchema.optional(),
  tools: z.array(z.string().min(1)).default([]),
};

const oauthSchema = z
  .object({
    clientId: z.string().default(''),
    clientSecret: z.union([z.object({ command: z.array(z.string().min(1)).min(1) }), z.object({ env: variableName })]).optional(),
    callbackPort: z.number().int().min(1).max(65_535).default(DEFAULT_MCP_CALLBACK_PORT),
    scope: z.string().default(''),
  })
  .refine((oauth) => oauth.clientSecret === undefined || oauth.clientId !== '', {
    message: 'a clientSecret needs the clientId of its app',
    path: ['clientSecret'],
  });

const mcpServerSchema = z
  .discriminatedUnion('transport', [
    z.object({
      ...common,
      transport: z.literal('stdio'),
      command: z.string().min(1),
      args: z.array(z.string()).default([]),
      env: z.record(z.string(), z.string()).default({}),
      tokenEnv: variableName.optional(),
    }),
    z.object({
      ...common,
      transport: z.literal('http'),
      url: z.string().min(1),
      headers: z.record(z.string(), z.string()).default({}),
      tokenHeader: z.string().default(''),
      oauth: oauthSchema.optional(),
    }),
  ])
  .refine((server) => server.transport === 'http' || server.token === undefined || server.tokenEnv !== undefined, {
    message: 'a stdio server with a token needs tokenEnv, the variable that the server reads it from',
    path: ['tokenEnv'],
  })
  .refine((server) => server.transport === 'stdio' || server.oauth === undefined || server.token === undefined, {
    message: 'a server logs in with oauth or takes a token, not both',
    path: ['oauth'],
  });

type McpServerEntry = z.infer<typeof mcpServerSchema>;

export const mcpServersSchema = z
  .array(mcpServerSchema)
  .default([])
  .refine((servers) => new Set(servers.map((server) => server.name)).size === servers.length, {
    message: 'two MCP servers have the same name',
  });

export function mcpServerOf(entry: McpServerEntry): McpServer {
  const shared = { name: entry.name, token: tokenOf(entry.token), tools: entry.tools };
  return entry.transport === 'stdio'
    ? { ...shared, transport: 'stdio', command: entry.command, args: entry.args, env: entry.env, tokenEnv: entry.tokenEnv ?? '' }
    : { ...shared, transport: 'http', url: entry.url, headers: entry.headers, tokenHeader: entry.tokenHeader, oauth: oauthOf(entry.oauth) };
}

function oauthOf(oauth: z.infer<typeof oauthSchema> | undefined): McpOAuth | null {
  return oauth === undefined
    ? null
    : { clientId: oauth.clientId, clientSecret: secretOf(oauth.clientSecret), callbackPort: oauth.callbackPort, scope: oauth.scope };
}

function secretOf(secret: z.infer<typeof oauthSchema>['clientSecret']): ProviderToken {
  if (secret === undefined) {
    return { kind: 'none' };
  }
  return 'env' in secret
    ? { kind: 'env', env: secret.env }
    : { kind: 'command', command: secret.command, refreshMinutes: DEFAULT_TOKEN_REFRESH_MINUTES };
}
