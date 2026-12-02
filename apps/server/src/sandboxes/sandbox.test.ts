import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { agentFor, sessionFor } from '../agents/index.ts';
import { fileCredentialStore } from '../credentials/index.ts';
import { DEFAULT_CONTAINER, HOST_SANDBOX, NO_SANDBOX_PROFILE } from '../domain/sandbox.ts';
import type { Team } from '../domain/tenancy.ts';
import { directoryExecutor } from '../executors/directory.ts';
import type { Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, seedTestTeam, TEST_TEAM } from '../store/testing.ts';
import { loadWorkflows } from '../workflow/loader.ts';
import { WorkflowRunner } from '../workflow/runner.ts';
import { DEVYARD_ROOT } from '../shared/devyard-worker.ts';
import { egressProxy } from './egress-proxy.ts';
import { containerSandbox } from './container.ts';
import { itemSandboxes } from './item-sandboxes.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';

const fakeAgent = fileURLToPath(new URL('../workflow/fixtures/fake-agent.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fakeAgent);
const fakeDockerDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const workflows = loadWorkflows(fileURLToPath(new URL('../../../../example/teams/web/workflows', import.meta.url)));
const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});

function listening(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address !== null ? address.port : 0);
    });
  });
}

function connectThrough(proxyPort: number, target: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const tunnel = request({ host: '127.0.0.1', port: proxyPort, method: 'CONNECT', path: target });
    tunnel.on('connect', (answer, socket) => {
      socket.destroy();
      resolve(answer.statusCode ?? 0);
    });
    tunnel.on('error', reject);
    tunnel.end();
  });
}

describe('the sandbox', () => {
  it('lets a step reach only the hosts of its allow-list', async () => {
    // given
    const target = createServer((_incoming, outgoing) => outgoing.end('ok'));
    const targetPort = await listening(target);
    const proxy = egressProxy(['127.0.0.1', '*.example.invalid']);
    const proxyPort = await listening(proxy);
    cleanups.push(
      () => void target.close(),
      () => void proxy.close(),
    );

    // when
    const allowed = await connectThrough(proxyPort, `127.0.0.1:${targetPort}`);
    const refused = await connectThrough(proxyPort, `localhost:${targetPort}`);

    // then
    expect([allowed, refused]).toEqual([200, 403]);
  });

  it('opens the cache volume to the user of the steps once, so the agent keeps its sessions there', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-sandbox-'));
    const calls = join(dir, 'docker-calls.jsonl');
    const path = process.env['PATH'];
    process.env['PATH'] = `${fakeDockerDir}${delimiter}${path ?? ''}`;
    process.env['FAKE_DOCKER_CALLS'] = calls;
    cleanups.push(() => {
      process.env['PATH'] = path;
      delete process.env['FAKE_DOCKER_CALLS'];
    });
    const sandbox = containerSandbox.open({
      settings: {
        ...HOST_SANDBOX,
        kind: 'container',
        container: { ...DEFAULT_CONTAINER, image: 'acme/devyard-agent:1', network: 'none', cacheVolume: 'acme-cache' },
      },
      profile: NO_SANDBOX_PROFILE,
      worktreeDir: dir,
      readOnlyDirs: [],
      credentials: { env: {}, filesDir: '' },
      name: 'DEMO-1',
    });

    // when
    await sandbox.prepare({ program: 'node', args: [] }, dir, 'agent');
    await sandbox.prepare({ program: 'sh', args: [] }, dir, 'gate');

    // then
    const opened = readFileSync(calls, 'utf8')
      .trim()
      .split('\n')
      .filter((line) => line.includes('chmod'));
    expect(opened.map((line) => JSON.parse(line))).toEqual([
      ['run', '--rm', '--user', '0:0', '--volume', 'acme-cache:/cache', 'acme/devyard-agent:1', 'chmod', '1777', '/cache'],
    ]);
  });

  it('runs the agent and the gate of each phase in a container with only the worktree and the credentials of its profile', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-sandbox-'));
    const calls = join(dir, 'docker-calls.jsonl');
    const path = process.env['PATH'];
    process.env['PATH'] = `${fakeDockerDir}${delimiter}${path ?? ''}`;
    process.env['FAKE_DOCKER_CALLS'] = calls;
    cleanups.push(() => {
      process.env['PATH'] = path;
      delete process.env['FAKE_DOCKER_CALLS'];
    });
    mkdirSync(join(dir, 'prompts'));
    for (const name of ['specify', 'build', 'review', 'publish', 'adopt']) {
      writeFileSync(join(dir, 'prompts', `${name}.md`), `${name} {itemId} round {round}`);
    }
    const store: Store = await openStore('sqlite::memory:');
    cleanups.push(() => store.close());
    await seedTestTeam(store);
    const team: Team = {
      ...TEST_TEAM,
      settings: {
        ...TEST_TEAM.settings,
        promptRoot: join(dir, 'prompts'),
        homeDir: dir,
        gate: [{ name: 'workspace', dir: '.', command: 'test -f built.txt' }],
        executor: { kind: 'directory', root: join(dir, 'workspaces') },
        agents: [scriptedProfile('fake-agent')],
        defaultAgent: { profile: 'fake', model: '', effort: '' },
        sandbox: {
          kind: 'container',
          defaultProfile: 'build',
          profiles: [
            { name: 'build', settingsFile: '', allowedHosts: ['registry.npmjs.org'], credentials: ['NPM_TOKEN'], credentialFiles: [] },
            { name: 'investigate', settingsFile: '', allowedHosts: ['grafana.example.invalid'], credentials: ['GRAFANA_TOKEN'], credentialFiles: [] },
          ],
          agentWrapper: [],
          gateWrapper: [],
          container: { ...DEFAULT_CONTAINER, image: 'acme/devyard-agent:1', cpus: 2, memory: '4g' },
        },
      },
    };
    await store.tenancy.upsertTeam(team);
    const credentials = fileCredentialStore(join(dir, 'credentials.json'));
    credentials.set(team.id, null, 'NPM_TOKEN', 'npm-secret');
    credentials.set(team.id, 'local', 'GRAFANA_TOKEN', 'grafana-secret');
    const investigating = workflows.map((workflow) => ({
      ...workflow,
      phases: workflow.phases.map((phase) => (phase.kind === 'agent' && phase.id === 'specifying' ? { ...phase, sandbox: 'investigate' } : phase)),
    }));
    const item = await store.work.createItem(newTestItem('DEMO-1', { workflow: 'delivery', phase: 'specifying', createdBy: 'local' }));
    await store.work.postMessage({ itemId: item.id, author: 'person', userId: 'local', body: '(person) The site of the sign-in.' });
    const runner = new WorkflowRunner({
      store,
      sessionOf: sessionFor,
      agentFor: (chosen, options) => agentFor(chosen, chosen.settings.defaultAgent, options),
      parallelItemsOf: () => 1,
      executorFor: () => directoryExecutor(join(dir, 'workspaces')),
      codeHostFor: () => {
        throw new Error('no code host in this test');
      },
      workflowsOf: () => investigating,
      runsDir: join(dir, 'runs'),
      pollMs: 1_000,
      now: () => new Date(),
      sandboxFor: itemSandboxes(credentials, ''),
    });

    // when
    const problems = await runner.tick();
    await runner.act(item.id, 'approve', {}, 'local');
    problems.push(...(await runner.tick()));

    // then
    const runs: string[][] = readFileSync(calls, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((args: string[]) => args[0] === 'run' && args.includes('--init') && args.includes('acme/devyard-agent:1'));
    const worktree = join(dir, 'workspaces', 'acme', 'web', 'DEMO-1');
    const credentialsOf = (args: string[]): string[] => args.filter((arg, index) => args[index - 1] === '--env' && /^[A-Z_]+$/.test(arg));
    const networkOf = (args: string[]): string => args[args.indexOf('--network') + 1] ?? '';
    expect(problems).toEqual([]);
    expect((await store.work.item(item.id))?.phase).toBe('code-review');
    expect(runs.map((args) => args.slice(args.indexOf('acme/devyard-agent:1') + 1, args.indexOf('acme/devyard-agent:1') + 2))).toEqual([
      ['node'],
      ['node'],
      ['sh'],
      ['node'],
    ]);
    expect(runs.map(credentialsOf)).toEqual([['GRAFANA_TOKEN'], ['NPM_TOKEN'], ['NPM_TOKEN'], ['NPM_TOKEN']]);
    expect(new Set(runs.map(networkOf)).size).toBe(2);
    expect(runs[1]).toEqual(expect.arrayContaining(['--volume', `${worktree}:${worktree}`, '--cpus', '2', '--memory', '4g', '--init', '--rm']));
    expect(runs[1]).toEqual(expect.arrayContaining([expect.stringMatching(/^CLAUDE_CODE_ENTRYPOINT=.+/)]));
    const mounts = runs.flatMap((args) => args.filter((_, index) => args[index - 1] === '--volume'));
    expect(
      mounts.every(
        (mount) =>
          mount.startsWith(`${worktree}:`) ||
          mount.startsWith(join(dir, 'runs')) ||
          mount === `${DEVYARD_ROOT}:${DEVYARD_ROOT}:ro` ||
          mount === 'devyard-cache:/cache',
      ),
    ).toBe(true);
    expect(existsSync(join(worktree, 'built.txt'))).toBe(true);
  });
});
