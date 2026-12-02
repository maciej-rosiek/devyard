import type { DeclaredProvider, ProviderToken } from './providers.ts';

export const MCP_TRANSPORTS = ['stdio', 'http'] as const;

export const DEFAULT_MCP_CALLBACK_PORT = 8739;

export const MCP_LOGIN_PREFIX = 'mcp:';

const VARIABLE_PLACEHOLDER = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

interface McpServerBase {
  name: string;
  token: ProviderToken;
  tools: string[];
}

export interface StdioMcpServer extends McpServerBase {
  transport: 'stdio';
  command: string;
  args: string[];
  env: Record<string, string>;
  tokenEnv: string;
}

export interface McpOAuth {
  clientId: string;
  clientSecret: ProviderToken;
  callbackPort: number;
  scope: string;
}

export interface HttpMcpServer extends McpServerBase {
  transport: 'http';
  url: string;
  headers: Record<string, string>;
  tokenHeader: string;
  oauth: McpOAuth | null;
}

export type McpServer = StdioMcpServer | HttpMcpServer;

export type OAuthMcpServer = HttpMcpServer & { oauth: McpOAuth };

export interface AgentTools {
  mcpServers: McpServer[];
  skills: string[];
}

export const NO_AGENT_TOOLS: AgentTools = { mcpServers: [], skills: [] };

export function mcpLoginKey(server: HttpMcpServer): string {
  return `${MCP_LOGIN_PREFIX}${server.url}`;
}

export function oauthMcpServersOf(profiles: readonly { tools: AgentTools }[]): OAuthMcpServer[] {
  return (profiles[0]?.tools ?? NO_AGENT_TOOLS).mcpServers.flatMap((server) =>
    server.transport === 'http' && server.oauth !== null ? [{ ...server, oauth: server.oauth }] : [],
  );
}

export function workerVariablesOf(providers: readonly DeclaredProvider[], { mcpServers }: AgentTools, listed: readonly string[]): string[] {
  const named = [
    ...listed,
    ...providers.flatMap(({ token }) => tokenVariables(token)),
    ...mcpServers.flatMap((server) => [...tokenVariables(server.token), ...(server.transport === 'http' ? httpServerVariables(server) : [])]),
  ];
  return [...new Set(named)].sort();
}

function tokenVariables(token: ProviderToken): string[] {
  return token.kind === 'env' ? [token.env] : [];
}

function httpServerVariables({ url, headers, oauth }: HttpMcpServer): string[] {
  const texts = [url, ...Object.values(headers), oauth?.clientId ?? ''];
  return [
    ...texts.flatMap((text) => [...text.matchAll(VARIABLE_PLACEHOLDER)].flatMap(([, name]) => (name === undefined ? [] : [name]))),
    ...(oauth === null ? [] : tokenVariables(oauth.clientSecret)),
  ];
}
