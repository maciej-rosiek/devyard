import type { ToolRegistration } from '@earendil-works/pi-durable';
import { TOOL_SEARCH_TOOL_NAME } from '@earendil-works/pi-durable/tool-search';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FetchLike, Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { mcpLoginKey } from '../../domain/agent-tools.ts';
import type { HttpMcpServer, McpServer, StdioMcpServer } from '../../domain/agent-tools.ts';
import { errorMessage } from '../../shared/errors.ts';
import type { AgentEnvironment } from './agent-environment.ts';
import { workerLoginStore } from './logins.ts';
import { oauthTokenSource } from './mcp-oauth.ts';
import { mcpTool, mcpToolName } from './mcp-tools.ts';
import { tokenSource } from './provider-token.ts';
import type { TokenSource } from './provider-token.ts';

const CONNECT_TIMEOUT_MS = 60_000;
const STDERR_TAIL = 2_000;
const UNAUTHORIZED = 401;
const VARIABLE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const CLIENT_INFO = { name: 'devyard', version: '1' };

export interface ConnectedMcpServer {
  name: string;
  tools: string[];
}

export interface McpConnections {
  servers: ConnectedMcpServer[];
  tools: ToolRegistration[];
  close(): Promise<void>;
}

interface Connection {
  server: McpServer;
  client: Client;
  tools: Tool[];
}

export interface ServerStart {
  cwd: string;
  environment: AgentEnvironment;
}

export async function connectMcpServers(servers: McpServer[], start: ServerStart, note: (text: string) => void): Promise<McpConnections> {
  const connections = (
    await Promise.all(
      servers.map((server) =>
        connect(server, start).catch((error: unknown) => {
          note(`Devyard: the MCP server ${server.name} did not start, so this run goes on without its tools: ${errorMessage(error)}`);
          return null;
        }),
      ),
    )
  ).filter((connection) => connection !== null);
  let closing: Promise<void> | undefined;
  return {
    servers: connections.map(({ server, tools }) => ({ name: server.name, tools: tools.map((tool) => mcpToolName(server.name, tool.name)) })),
    tools: connections.flatMap(({ server, client, tools }) => tools.map((tool) => mcpTool(server.name, client, tool))),
    close: () => {
      closing ??= Promise.allSettled(connections.map(({ client }) => client.close())).then(() => undefined);
      return closing;
    },
  };
}

async function connect(declared: McpServer, start: ServerStart): Promise<Connection> {
  const server = withVariables(declared);
  const tokens = tokensOf(declared, server);
  const token = tokens === undefined ? undefined : await tokens.current();
  if (server.token.kind === 'env' && token === undefined) {
    throw new Error(`its token variable ${server.token.env} is not set`);
  }
  const started = server.transport === 'stdio' ? stdioTransport(server, start, token) : httpTransport(server, tokens);
  const client = new Client(CLIENT_INFO);
  try {
    await client.connect(started.transport, { timeout: CONNECT_TIMEOUT_MS });
    const tools = await listedTools(client);
    return { server, client, tools: server.tools.length === 0 ? tools : tools.filter((tool) => server.tools.includes(tool.name)) };
  } catch (error) {
    await client.close().catch(() => undefined);
    const stderr = started.stderr().trim();
    throw new Error(stderr === '' ? errorMessage(error) : `${errorMessage(error)}; its stderr ended with: ${stderr}`);
  }
}

function tokensOf(declared: McpServer, server: McpServer): TokenSource | undefined {
  if (declared.transport === 'http' && server.transport === 'http' && server.oauth !== null) {
    return oauthTokenSource({ ...server, oauth: server.oauth }, mcpLoginKey(declared), workerLoginStore());
  }
  return server.token.kind === 'none' ? undefined : tokenSource(server.token, `the MCP server ${server.name}`);
}

async function listedTools(client: Client): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor === undefined ? undefined : { cursor }, { timeout: CONNECT_TIMEOUT_MS });
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return tools;
}

interface StartedTransport {
  transport: Transport;
  stderr(): string;
}

export function withVariables<Server extends McpServer>(server: Server): Server {
  const missing = new Set<string>();
  const expand = (text: string): string =>
    text.replace(VARIABLE, (_, name: string) => {
      const value = process.env[name];
      if (value === undefined) {
        missing.add(name);
      }
      return value ?? '';
    });
  const expandValues = (values: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(values).map(([name, value]) => [name, expand(value)]));
  const resolved: Server =
    server.transport === 'stdio'
      ? { ...server, command: expand(server.command), args: server.args.map(expand), env: expandValues(server.env) }
      : {
          ...server,
          url: expand(server.url),
          headers: expandValues(server.headers),
          oauth: server.oauth === null ? null : { ...server.oauth, clientId: expand(server.oauth.clientId) },
        };
  if (missing.size > 0) {
    throw new Error(`the variables it needs are not set: ${[...missing].join(', ')}`);
  }
  return resolved;
}

function stdioTransport(server: StdioMcpServer, { cwd, environment }: ServerStart, token: string | undefined): StartedTransport {
  const transport = new StdioClientTransport({
    command: server.command,
    args: server.args,
    env: { ...environment, ...server.env, ...(token === undefined ? {} : { [server.tokenEnv]: token }) },
    cwd,
    stderr: 'pipe',
  });
  let tail = '';
  transport.stderr?.on('data', (chunk: Buffer) => {
    tail = `${tail}${chunk.toString()}`.slice(-STDERR_TAIL);
  });
  return { transport, stderr: () => tail };
}

function httpTransport(server: HttpMcpServer, tokens: TokenSource | undefined): StartedTransport {
  const transport = new StreamableHTTPClientTransport(new URL(server.url), {
    requestInit: { headers: server.headers },
    fetch: tokens === undefined ? globalThis.fetch : fetchWithToken(server.tokenHeader, tokens),
  });
  return { transport, stderr: () => '' };
}

function fetchWithToken(tokenHeader: string, tokens: TokenSource): FetchLike {
  const send = (url: string | URL, init: RequestInit | undefined, token: string | undefined): Promise<Response> => {
    const headers = new Headers(init?.headers);
    if (token !== undefined) {
      headers.set(tokenHeader === '' ? 'authorization' : tokenHeader, tokenHeader === '' ? `Bearer ${token}` : token);
    }
    return globalThis.fetch(url, { ...init, headers });
  };
  return async (url, init) => {
    const signal = init?.signal ?? undefined;
    const token = await tokens.current(signal);
    const response = await send(url, init, token);
    if (response.status !== UNAUTHORIZED) {
      return response;
    }
    const renewed = await tokens.renewed(signal);
    if (renewed === undefined || renewed === token) {
      return response;
    }
    await response.body?.cancel();
    return send(url, init, renewed);
  };
}

export function mcpPrompt(servers: ConnectedMcpServer[]): string | undefined {
  const offering = servers.filter((server) => server.tools.length > 0);
  if (offering.length === 0) {
    return undefined;
  }
  return [
    `The tools of these MCP servers are not offered to you yet. Load the ones you need with ${TOOL_SEARCH_TOOL_NAME}, searching for what you want to do or for the name of the server, then call them:`,
    '',
    ...offering.map((server) => `- ${server.name}: ${server.tools.length} tools, named mcp__${server.name}__<tool>`),
  ].join('\n');
}
