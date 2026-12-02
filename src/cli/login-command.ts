import { createInterface } from 'node:readline/promises';
import { logInToMcpServer, logInToProvider, logOutOfMcpServer, logOutOfProvider } from '../agents/index.ts';
import { MCP_LOGIN_PREFIX, mcpLoginKey } from '../domain/agent-tools.ts';
import type { OAuthMcpServer } from '../domain/agent-tools.ts';
import { providerLoginNames } from '../credentials/index.ts';
import type { LoginScope } from '../credentials/index.ts';

export const LOGIN_USAGE = `devyard login [--developer <user>]                 list the logins
devyard login <provider> [--developer <user>]      log in to a provider of pi-ai, such as github-copilot
devyard login mcp:<server> [--developer <user>] [--team <team>]
                                                   log in to an MCP server of a team with oauth; --team when two teams name different servers so
devyard logout <provider> | mcp:<server> [--developer <user>] [--team <team>]
                                                   remove the login`;

export interface TeamMcpServers {
  team: string;
  servers: OAuthMcpServer[];
}

interface LoginPrompt {
  type: 'text' | 'secret' | 'select' | 'manual_code';
  message: string;
  placeholder?: string;
  options?: readonly { id: string; label: string }[];
}

type LoginEvent =
  | { type: 'info'; message: string; links?: readonly { url: string; label?: string }[] }
  | { type: 'auth_url'; url: string; instructions?: string }
  | { type: 'device_code'; userCode: string; verificationUri: string }
  | { type: 'progress'; message: string };

const OPTIONS = ['--developer', '--team'];

export async function loginCommand(
  command: 'login' | 'logout',
  args: string[],
  loginsFile: string,
  teamMcpServers: () => TeamMcpServers[],
): Promise<string> {
  const optionAt = (name: string): number => args.indexOf(name);
  const optionValue = (name: string): string => (optionAt(name) === -1 ? '' : (args[optionAt(name) + 1] ?? ''));
  const values = new Set(OPTIONS.filter((name) => optionAt(name) !== -1).map((name) => optionAt(name) + 1));
  const developer = optionValue('--developer');
  const [provider] = args.filter((arg, index) => !arg.startsWith('--') && !values.has(index));
  const scope: LoginScope = { developer, withDefault: false };
  const owner = developer === '' ? 'everyone without a login of their own' : developer;
  if (provider === undefined) {
    if (command === 'logout') {
      throw new Error(LOGIN_USAGE);
    }
    return `logins of ${owner}: ${providerLoginNames(loginsFile, scope).join(', ') || 'none'}`;
  }
  if (provider.startsWith(MCP_LOGIN_PREFIX)) {
    const server = mcpServerNamed(provider.slice(MCP_LOGIN_PREFIX.length), optionValue('--team'), teamMcpServers());
    if (command === 'logout') {
      await logOutOfMcpServer(server, loginsFile, scope);
      return `removed the login to the MCP server ${server.name} of ${owner}`;
    }
    await logInToMcpServer(server, loginsFile, scope, (url) => console.log(`Open ${url}`));
    return `saved the login to the MCP server ${server.name} (${mcpLoginKey(server)}) for ${owner} in ${loginsFile}`;
  }
  if (command === 'logout') {
    await logOutOfProvider(provider, loginsFile, scope);
    return `removed the login to ${provider} of ${owner}`;
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new Promise<never>((_answered, reject) =>
    terminal.once('close', () => reject(new Error('the login ended without an answer on stdin'))),
  );
  closed.catch(() => undefined);
  try {
    await logInToProvider(provider, loginsFile, scope, {
      prompt: (prompt) => Promise.race([terminal.question(questionOf(prompt)), closed]),
      notify: (event) => console.log(textOf(event)),
    });
  } finally {
    terminal.close();
  }
  return `saved the login to ${provider} for ${owner} in ${loginsFile}`;
}

function questionOf({ message, placeholder, options }: LoginPrompt): string {
  const choices = (options ?? []).map((option) => `  ${option.id}: ${option.label}`);
  return [message, ...choices, `${placeholder === undefined ? '' : `(${placeholder}) `}> `].join('\n');
}

function textOf(event: LoginEvent): string {
  switch (event.type) {
    case 'info':
      return [event.message, ...(event.links ?? []).map((link) => `${link.label ?? 'More'}: ${link.url}`)].join('\n');
    case 'auth_url':
      return `Open ${event.url}${event.instructions === undefined ? '' : `\n${event.instructions}`}`;
    case 'device_code':
      return `Open ${event.verificationUri} and enter the code ${event.userCode}`;
    case 'progress':
      return event.message;
  }
}

function mcpServerNamed(name: string, team: string, teams: TeamMcpServers[]): OAuthMcpServer {
  const declaring = teams.filter((candidate) => team === '' || candidate.team === team || candidate.team.endsWith(`/${team}`));
  const found = declaring.flatMap((candidate) =>
    candidate.servers.filter((server) => server.name === name).map((server) => ({ team: candidate.team, server })),
  );
  const distinct = [...new Map(found.map((entry) => [mcpLoginKey(entry.server), entry])).values()];
  const [only] = distinct;
  if (only === undefined) {
    throw new Error(`no team${team === '' ? '' : ` named ${team}`} declares an MCP server ${name} with oauth`);
  }
  if (distinct.length > 1) {
    throw new Error(
      `the teams ${distinct.map((entry) => entry.team).join(', ')} declare different MCP servers named ${name}. Pick one with --team <team>`,
    );
  }
  return only.server;
}
