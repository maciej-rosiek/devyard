import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import { z } from 'zod';

const EXAMPLE_TEAM = fileURLToPath(new URL('../../example/teams/web/', import.meta.url));
const SCRIPTED_MODEL = fileURLToPath(new URL('./scripted-model.ts', import.meta.url));
const FAKE_GH = fileURLToPath(new URL('./fake-gh.cjs', import.meta.url));
export const REPOSITORIES = ['acme-web', 'acme-api'];
export const GITHUB_OWNER_URL = 'https://github.com/acme/';

export interface AgentRow {
  prompt: string;
  round: number;
  outcome: string;
  asks: string;
  writes: boolean;
  waits: boolean;
  splits: string;
  title: string;
}

export interface Workspace {
  dir: string;
  configFile: string;
  dataDir: string;
  scenarioFile: string;
  ghStateFile: string;
  linearFile: string;
  pidDir: string;
  env: Record<string, string>;
}

const phaseSchema = z.object({ id: z.string(), kind: z.string(), prompt: z.string().optional() }).loose();
const workflowFileSchema = z
  .object({
    name: z.string(),
    phases: z.array(phaseSchema),
    sideSteps: z.array(z.object({ id: z.string(), prompt: z.string() }).loose()).default([]),
  })
  .loose();

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: join(cwd, '..', '..', 'gitconfig') } });
}

function originsIn(dir: string): void {
  const origins = join(dir, 'origins');
  mkdirSync(origins);
  for (const name of REPOSITORIES) {
    const source = join(dir, 'sources', name);
    mkdirSync(source, { recursive: true });
    git(source, 'init', '--quiet', '--initial-branch', 'main');
    writeFileSync(join(source, 'README.md'), `# ${name}\n`);
    git(source, 'add', '.');
    git(source, 'commit', '--quiet', '-m', 'first');
    execFileSync('git', ['clone', '--bare', '--quiet', source, join(origins, `${name}.git`)], { stdio: 'ignore' });
  }
}

export function promptOf(prompt: string, round: string): string {
  return `prompt:${prompt} round:${round}`;
}

export function promptsByPhase(workflowsDir: string, workflow: string): Map<string, string> {
  const byPhase = new Map<string, string>();
  for (const file of readdirSync(workflowsDir)) {
    const parsed = workflowFileSchema.parse(parse(readFileSync(join(workflowsDir, file), 'utf8')));
    if (parsed.name === workflow) {
      parsed.phases.forEach((phase) => phase.prompt && byPhase.set(phase.id, phase.prompt));
      parsed.sideSteps.forEach((step) => byPhase.set(step.id, step.prompt));
    }
  }
  return byPhase;
}

export function createWorkspace(): Workspace {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-e2e-'));
  const config = join(dir, 'config');
  const team = join(config, 'teams', 'web');
  const bin = join(dir, 'bin');
  const pidDir = join(dir, 'agents');
  mkdirSync(team, { recursive: true });
  mkdirSync(bin);
  mkdirSync(pidDir);
  writeFileSync(
    join(dir, 'gitconfig'),
    `[user]\n\tname = Devyard E2E\n\temail = e2e@example.invalid\n[url "${join(dir, 'origins')}/"]\n\tinsteadOf = ${GITHUB_OWNER_URL}\n[init]\n\tdefaultBranch = main\n`,
  );
  originsIn(dir);
  cpSync(join(EXAMPLE_TEAM, 'workflows'), join(team, 'workflows'), { recursive: true });
  cpSync(join(EXAMPLE_TEAM, 'skills'), join(team, 'skills'), { recursive: true });
  mkdirSync(join(team, 'prompts'));
  for (const file of readdirSync(join(team, 'workflows'))) {
    const parsed = workflowFileSchema.parse(parse(readFileSync(join(team, 'workflows', file), 'utf8')));
    for (const prompt of [
      ...parsed.phases.flatMap((phase) => (phase.prompt ? [phase.prompt] : [])),
      ...parsed.sideSteps.map((step) => step.prompt),
    ]) {
      writeFileSync(join(team, 'prompts', prompt), promptOf(prompt, '{round}'));
    }
  }
  const example = z.object({ settings: z.record(z.string(), z.unknown()) }).parse(parse(readFileSync(join(EXAMPLE_TEAM, 'team.yaml'), 'utf8')));
  const settings = {
    ...example.settings,
    homeDir: '.',
    repositories: REPOSITORIES.map((name) => ({ name, cloneUrl: `${GITHUB_OWNER_URL}${name}.git`, defaultBranch: 'main' })),
    executor: { kind: 'git-worktree', root: join(dir, 'worktrees') },
    gate: REPOSITORIES.map((name) => ({ name, dir: `repos/${name}`, command: 'test -f built.txt' })),
    limits: { parallelItems: 2, agentTimeoutMinutes: 5, quietAfterResultMinutes: 0 },
    agents: [{ name: 'fake', provider: 'scripted', default: { model: 'scripted-model' } }],
    defaultAgent: { profile: 'fake', model: '', effort: '' },
  };
  writeFileSync(join(team, 'team.yaml'), stringify({ settings }));
  writeFileSync(
    join(team, 'sources.yaml'),
    stringify({
      sources: [
        {
          id: 'linear',
          kind: 'linear',
          name: 'Linear',
          config: { team: 'Acme Web', statusOrder: ['Todo', 'Backlog'], openStatuses: ['Todo'] },
          watches: [
            { id: 'linear-todo', name: 'Todo of Acme Web', workflow: 'delivery', autoAccept: false, enabled: true, pollMinutes: 60, filter: {} },
          ],
        },
        {
          id: 'github',
          kind: 'github',
          name: 'GitHub',
          config: { repositories: ['acme/acme-web'], statusLabels: ['In Progress', 'In Review'], label: 'devyard' },
          updates: { start: { status: 'In Progress', assignee: 'me' }, done: { status: 'Closed', assignee: 'grace' }, settled: { status: 'Closed' } },
          watches: [
            {
              id: 'github-open',
              name: 'Open issues of acme-web',
              workflow: 'delivery',
              autoAccept: false,
              enabled: true,
              pollMinutes: 60,
              filter: {},
            },
          ],
        },
        { id: 'manual', kind: 'manual', name: 'Manual', config: {} },
      ],
    }),
  );
  writeFileSync(
    join(team, 'triggers.yaml'),
    stringify({
      triggers: [
        {
          id: 'reviews',
          name: 'Pull request feedback',
          kind: 'pull-request',
          events: ['checks-failed', 'changes-requested'],
          from: ['code-review'],
          to: 'building',
          resetCounters: ['buildRounds'],
          pollMinutes: 0.02,
        },
      ],
    }),
  );
  const configFile = join(config, 'devyard.yaml');
  writeFileSync(
    configFile,
    stringify({ organizations: [{ slug: 'acme', name: 'Acme', teams: [{ slug: 'web', name: 'Acme Web', dir: 'teams/web' }] }] }),
  );
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_GH}" "$@"\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  const workspace: Workspace = {
    dir,
    configFile,
    dataDir: join(dir, 'data'),
    scenarioFile: join(dir, 'scenario.json'),
    ghStateFile: join(dir, 'gh.json'),
    linearFile: join(dir, 'linear.json'),
    pidDir,
    env: {},
  };
  writeFileSync(workspace.scenarioFile, '[]');
  writeFileSync(workspace.ghStateFile, JSON.stringify({ pullRequests: [], issues: [] }));
  writeFileSync(workspace.linearFile, JSON.stringify({ issues: [] }));
  workspace.env = {
    PATH: `${bin}:${process.env['PATH'] ?? ''}`,
    GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'),
    E2E_SCENARIO: workspace.scenarioFile,
    E2E_GH: workspace.ghStateFile,
    E2E_LINEAR: workspace.linearFile,
    E2E_PIDS: pidDir,
    AGENT_TEST_PROVIDERS: SCRIPTED_MODEL,
    XDG_CACHE_HOME: join(dir, 'cache'),
  };
  return workspace;
}
