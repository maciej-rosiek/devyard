import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { openDevyard, runnerLease, thisProcess } from '../app/index.ts';
import type { DevyardOptions } from '../app/index.ts';
import { killRunningAgentsNow } from '../agents/index.ts';
import { LOCAL_USER } from '../api/index.ts';
import { oauthMcpServersOf } from '../domain/agent-tools.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { errorMessage } from '../shared/errors.ts';
import { fileCredentialStore, LOGINS_FILE_VARIABLE } from '../credentials/index.ts';
import { credentialsCommand } from './credentials-command.ts';
import { loginCommand } from './login-command.ts';
import type { TeamMcpServers } from './login-command.ts';
import { seedTeams } from './seed.ts';
import { readTeamSeeds } from './team-seed.ts';
import { webApp } from './web-app.ts';

const USAGE = `devyard serve [port] [--view-only]  run Devyard: the API and the web app on port DEVYARD_PORT or ${4710}, the workflow runner, the watches and the write-back; --view-only serves the API and the web app only, and so does a serve while another Devyard runs the items of the same store
devyard migrate              bring the database schema up to date
devyard tick                 do one pass over the items of every team, without the web app; it does nothing while another Devyard runs the items
devyard status               print the phase of each item
devyard credentials ...      list, set or remove the credentials that a sandbox profile gives to a step
devyard login [<provider>]   log in to a model provider with a login, such as github-copilot, or to an MCP server with oauth as mcp:<server>, or list the logins; devyard logout <provider> removes one

Devyard reads devyard.yaml in the current folder (DEVYARD_CONFIG names another file) and .env next to it. Every command first brings the database up to date and seeds the organizations, teams, sources and watches of that file.`;

const DEFAULT_PORT = 4710;
const STOP_AGENTS_WINDOW_MS = 3_000;
const devyardRoot = resolve(import.meta.dirname, '..', '..', '..', '..');
const configFile = resolve(process.env['DEVYARD_CONFIG'] ?? 'devyard.yaml');
const configDir = dirname(configFile);

const envFile = join(configDir, '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const dataDir = resolve(configDir, process.env['DEVYARD_DATA_DIR'] ?? '.devyard');

const options: DevyardOptions = {
  databaseUrl: process.env['DEVYARD_DATABASE_URL'] ?? `sqlite:${join(dataDir, 'devyard.db')}`,
  runsDir: process.env['DEVYARD_RUNS_DIR'] ?? join(dataDir, 'runs'),
  localFile: join(dataDir, 'preferences.json'),
  credentialsFile: join(dataDir, 'credentials.json'),
  loginsFile: join(dataDir, 'provider-logins.json'),
  auth: process.env['DEVYARD_AUTH'],
  agentForOneCommand: process.env['DEVYARD_AGENT'],
  env: process.env,
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

mkdirSync(dataDir, { recursive: true });
process.env[LOGINS_FILE_VARIABLE] ??= options.loginsFile;

async function withStore(task: (store: Store) => Promise<void>): Promise<void> {
  const store = await openStore(options.databaseUrl);
  try {
    await task(store);
  } finally {
    await store.close();
  }
}

async function seed(store: Store): Promise<void> {
  await seedTeams(store, readTeamSeeds(configFile), LOCAL_USER);
}

function teamMcpServers(): TeamMcpServers[] {
  return readTeamSeeds(configFile).map(({ organization, team }) => ({
    team: `${organization.slug}/${team.slug}`,
    servers: oauthMcpServersOf(team.settings.agents),
  }));
}

async function status(store: Store): Promise<void> {
  for (const team of await store.tenancy.allTeams()) {
    const running = await store.steps.runningSteps(team.id);
    for (const item of await store.work.items(team.id, { archived: false })) {
      const step = running.find((candidate) => candidate.itemId === item.id);
      console.log(`${team.slug}\t${item.key}\t${item.phase}\t${step?.name ?? '-'}\t${item.title}`);
    }
  }
}

async function serveDevyard(port: number, viewOnly: boolean): Promise<void> {
  const devyard = await openDevyard(options);
  const app = new Hono();
  app.route('/', devyard.api);
  app.get('*', webApp(join(devyardRoot, 'apps', 'web', 'dist')));
  const hostname = process.env['DEVYARD_HOST'] ?? '127.0.0.1';
  const server = serve({ fetch: app.fetch, port, hostname }, () => console.log(`devyard: http://${hostname}:${port}/`));
  const lease = viewOnly
    ? null
    : runnerLease({
        leases: devyard.store.leases,
        holder: thisProcess(),
        now: () => new Date(),
        startActing: () => devyard.start(),
        stopActing: () => devyard.stopActing(),
        onWaiting: (other) =>
          console.log(`devyard: another Devyard (${other}) runs the items of this store; this one serves the board only until it stops`),
        log: (line) => console.error(line),
      });
  let signals = 0;
  let askToStopAgents: () => void = () => undefined;
  const secondSignal = new Promise<'stop-agents'>((resolve) => {
    askToStopAgents = () => resolve('stop-agents');
  });
  const stopServing = async (): Promise<void> => {
    const windowOver = new Promise<'keep-agents'>((resolve) => setTimeout(() => resolve('keep-agents'), STOP_AGENTS_WINDOW_MS));
    const actedOnItems = (await lease?.stop()) ?? false;
    const agents = actedOnItems ? await devyard.runner.runningAgentsOnThisHost() : [];
    if (agents.length > 0 && (await Promise.race([secondSignal, windowOver])) === 'stop-agents') {
      await devyard.runner.stopRunningAgents(agents);
      console.log(`devyard: stopped ${agents.length} running agent${agents.length === 1 ? '' : 's'}`);
    }
    await devyard.stop();
  };
  const shutdown = () => {
    signals += 1;
    if (signals === 2) {
      askToStopAgents();
      return;
    }
    if (signals > 2) {
      killRunningAgentsNow();
      process.exit(1);
    }
    console.log(
      `devyard: stopping. Running agents keep running, and Devyard picks them up when it starts again. Press Ctrl-C again within ${STOP_AGENTS_WINDOW_MS / 1000} seconds to stop them now`,
    );
    server.close();
    void stopServing().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await lease?.start();
}

async function tick(): Promise<void> {
  const devyard = await openDevyard(options);
  let ticking = false;
  const lease = runnerLease({
    leases: devyard.store.leases,
    holder: thisProcess(),
    now: () => new Date(),
    startActing: () => undefined,
    stopActing: async () => {
      if (ticking) {
        killRunningAgentsNow();
        process.exit(1);
      }
    },
    onWaiting: (other) => console.error(`devyard: another Devyard (${other}) runs the items of this store; tick does nothing`),
    log: (line) => console.error(line),
  });
  try {
    if (await lease.start()) {
      ticking = true;
      for (const problem of await devyard.runner.tick()) {
        console.error(`problem: ${problem}`);
      }
    } else {
      process.exitCode = 1;
    }
  } finally {
    ticking = false;
    await lease.stop();
    await devyard.stop();
  }
}

const [command, ...args] = process.argv.slice(2);
const COMMANDS = ['serve', 'migrate', 'tick', 'status', 'credentials'];

if (command !== undefined && COMMANDS.includes(command)) {
  await withStore(seed).catch((error: unknown) => fail(errorMessage(error)));
}

switch (command) {
  case 'serve':
    await serveDevyard(
      Number(args.find((arg) => !arg.startsWith('--')) ?? process.env['DEVYARD_PORT'] ?? DEFAULT_PORT),
      args.includes('--view-only'),
    );
    break;
  case 'migrate':
    console.log(`the database schema is up to date, and the teams of ${configFile} are seeded`);
    break;
  case 'tick':
    await tick();
    break;
  case 'status':
    await withStore(status);
    break;
  case 'credentials':
    await withStore(async (store) => console.log(await credentialsCommand(store, fileCredentialStore(options.credentialsFile), args))).catch(
      (error: unknown) => fail(errorMessage(error)),
    );
    break;
  case 'login':
  case 'logout':
    console.log(await loginCommand(command, args, options.loginsFile, teamMcpServers).catch((error: unknown) => fail(errorMessage(error))));
    break;
  default:
    console.log(USAGE);
}
