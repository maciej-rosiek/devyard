import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActionRequest, ArchiveRequest, InboxResponse, ItemCard, ItemDetail } from '../../apps/server/src/api/contract.ts';
import type { SourceUpdateAnswer } from '../../apps/server/src/domain/work.ts';
import { createWorkspace, promptsByPhase } from './config.ts';
import type { AgentRow, Workspace } from './config.ts';

const MAIN = fileURLToPath(new URL('../../apps/server/src/cli/main.ts', import.meta.url));
const TEAM_PATH = '/api/orgs/acme/teams/web';
const WAIT_MS = 30_000;
const POLL_MS = 100;

export type ScenarioRow = Omit<AgentRow, 'prompt'> & { phase: string };

interface GithubIssue {
  repository: string;
  number: number;
  title: string;
  body: string;
  state: string;
  labels: string[];
  assignees: string[];
  comments: { body: string }[];
  updatedAt: string;
}

interface GhState {
  pullRequests: unknown[];
  issues: GithubIssue[];
}

export interface PullRequestFacts {
  branch: string;
  repository: string;
  failedChecks: string[];
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

export async function until<T>(what: string, probe: () => Promise<T | undefined>, timeoutMs = WAIT_MS): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value !== undefined) {
        return value;
      }
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`waited ${timeoutMs / 1000}s for ${what}${last instanceof Error ? `: ${last.message}` : ''}`);
}

export class Devyard {
  readonly workspace: Workspace;
  private server: ChildProcess | null = null;
  private port = 0;
  private log = '';
  private readonly changes: number[] = [];
  private events: AbortController | null = null;

  private constructor(workspace: Workspace) {
    this.workspace = workspace;
  }

  static create(): Devyard {
    return new Devyard(createWorkspace());
  }

  promptOf(workflow: string, phase: string): string {
    const prompt = promptsByPhase(join(this.workspace.configFile, '..', 'teams', 'web', 'workflows'), workflow).get(phase);
    if (prompt === undefined) {
      throw new Error(`the workflow ${workflow} has no agent phase ${phase}`);
    }
    return prompt;
  }

  scenario(workflow: string, rows: ScenarioRow[]): void {
    const resolved: AgentRow[] = rows.map(({ phase, ...row }) => ({ ...row, prompt: this.promptOf(workflow, phase) }));
    writeFileSync(this.workspace.scenarioFile, JSON.stringify(resolved));
  }

  linearIssue(identifier: string, title: string, status: string): void {
    const linear: { issues: unknown[] } = JSON.parse(readFileSync(this.workspace.linearFile, 'utf8'));
    writeFileSync(
      this.workspace.linearFile,
      JSON.stringify({ issues: [...linear.issues, { identifier, title, status, description: `The issue ${identifier}.` }] }),
    );
  }

  linearStatusOf(identifier: string): string {
    const linear: { issues: { identifier: string; status: string }[] } = JSON.parse(readFileSync(this.workspace.linearFile, 'utf8'));
    return linear.issues.find((issue) => issue.identifier === identifier)?.status ?? '';
  }

  pullRequest({ branch, repository, failedChecks }: PullRequestFacts): void {
    const url = `https://github.com/acme/${repository}/pull/7`;
    const pullRequest = {
      url,
      state: 'OPEN',
      headRefName: branch,
      headRefOid: `sha-${failedChecks.length}`,
      updatedAt: new Date().toISOString(),
      reviewDecision: 'REVIEW_REQUIRED',
      mergeable: 'MERGEABLE',
      statusCheckRollup: failedChecks.map((name) => ({ name, conclusion: 'FAILURE' })),
      reviews: [],
      comments: [],
    };
    writeFileSync(this.workspace.ghStateFile, JSON.stringify({ ...this.ghState(), pullRequests: [pullRequest] }));
  }

  githubIssue(externalId: string, title: string): void {
    const [repository = '', number = ''] = externalId.split('#');
    const issue: GithubIssue = {
      repository,
      number: Number(number),
      title,
      body: `The issue ${externalId}.`,
      state: 'OPEN',
      labels: [],
      assignees: [],
      comments: [],
      updatedAt: new Date().toISOString(),
    };
    const state = this.ghState();
    writeFileSync(this.workspace.ghStateFile, JSON.stringify({ ...state, issues: [...state.issues, issue] }));
  }

  githubIssueOf(externalId: string): GithubIssue | undefined {
    const [repository = '', number = ''] = externalId.split('#');
    return this.ghState().issues.find((issue) => issue.repository === repository && issue.number === Number(number));
  }

  private ghState(): GhState {
    const state: Partial<GhState> = JSON.parse(readFileSync(this.workspace.ghStateFile, 'utf8'));
    return { pullRequests: state.pullRequests ?? [], issues: state.issues ?? [] };
  }

  async start(): Promise<void> {
    this.port = await freePort();
    const env = {
      ...process.env,
      ...this.workspace.env,
      DEVYARD_CONFIG: this.workspace.configFile,
      DEVYARD_DATA_DIR: this.workspace.dataDir,
      DEVYARD_TRIGGER_SECONDS: '1',
      DEVYARD_HOST: '127.0.0.1',
    };
    const server = spawn(process.execPath, [MAIN, 'serve', String(this.port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    this.server = server;
    const record = (chunk: Buffer): void => {
      this.log += chunk.toString('utf8');
    };
    server.stdout?.on('data', record);
    server.stderr?.on('data', record);
    await until('the server to listen', async () => (this.log.includes('devyard: http://') ? true : undefined));
    this.listenToEvents();
  }

  async stop(): Promise<void> {
    await this.end('SIGTERM');
  }

  async crash(): Promise<void> {
    await this.end('SIGKILL');
  }

  private async end(signal: NodeJS.Signals): Promise<void> {
    this.events?.abort();
    const server = this.server;
    this.server = null;
    if (server === null || server.exitCode !== null) {
      return;
    }
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill(signal);
    await exited;
  }

  url(path: string): string {
    return `http://127.0.0.1:${this.port}${path}`;
  }

  serverLog(): string {
    return this.log;
  }

  stepFolders(): string[] {
    const runs = join(this.workspace.dataDir, 'runs', 'acme', 'web');
    return existsSync(runs)
      ? readdirSync(runs).flatMap((item) => readdirSync(join(runs, item, 'steps')).map((step) => join(runs, item, 'steps', step)))
      : [];
  }

  eventsSeen(): number {
    return this.changes.length;
  }

  private listenToEvents(): void {
    const controller = new AbortController();
    this.events = controller;
    void fetch(`http://127.0.0.1:${this.port}/api/events`, { signal: controller.signal })
      .then(async (response) => {
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();
        for (let chunk = await reader?.read(); chunk && !chunk.done; chunk = await reader?.read()) {
          const text = decoder.decode(chunk.value);
          for (const match of text.matchAll(/^event: change$/gm)) {
            this.changes.push(match.index);
          }
        }
      })
      .catch(() => undefined);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`http://127.0.0.1:${this.port}${TEAM_PATH}${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${method} ${path} answered ${response.status}: ${text}`);
    }
    return text === '' ? JSON.parse('null') : JSON.parse(text);
  }

  createItem(title: string, workflow: string): Promise<ItemCard> {
    return this.call<ItemCard>('POST', '/items', { title, description: `The work of ${title}.`, repositories: [], workflow });
  }

  item(key: string): Promise<ItemDetail> {
    return this.call<ItemDetail>('GET', `/items/${encodeURIComponent(key)}`);
  }

  async act(key: string, action: string, request: ActionRequest = {}): Promise<void> {
    await this.call<ItemCard>('POST', `/items/${encodeURIComponent(key)}/actions/${action}`, request);
  }

  async waitForPhase(key: string, phase: string, timeoutMs = WAIT_MS): Promise<ItemDetail> {
    return until(
      `${key} to reach ${phase}`,
      async () => {
        const item = await this.item(key);
        return item.phase.id === phase && !item.steps.some((step) => step.state === 'running') ? item : undefined;
      },
      timeoutMs,
    );
  }

  async refreshInbox(): Promise<InboxResponse> {
    return this.call<InboxResponse>('POST', '/inbox/refresh');
  }

  async post(path: string, body: unknown): Promise<void> {
    await this.call<ItemCard>('POST', path, body);
  }

  async archive(key: string, request: ArchiveRequest): Promise<void> {
    await this.call<ItemCard>('POST', `/items/${encodeURIComponent(key)}/archive`, request);
  }

  async accept(externalId: string, workflow: string, sourceUpdate?: SourceUpdateAnswer): Promise<string> {
    const inbox = await this.call<InboxResponse>('GET', '/inbox?state=new');
    const entry = inbox.entries.find((candidate) => candidate.externalId === externalId);
    if (!entry) {
      throw new Error(`the inbox has no entry ${externalId}`);
    }
    const card = await this.call<ItemCard>('POST', `/inbox/${entry.id}/accept`, {
      workflow,
      ...(sourceUpdate === undefined ? {} : { sourceUpdate }),
    });
    return card.key;
  }

  releaseAgent(workflow: string, phase: string, round: number): void {
    writeFileSync(join(this.workspace.pidDir, `${this.promptOf(workflow, phase)}-${round}.pid.release`), '');
  }

  agentPid(workflow: string, phase: string, round: number): number | undefined {
    const file = join(this.workspace.pidDir, `${this.promptOf(workflow, phase)}-${round}.pid`);
    return existsSync(file) ? Number(readFileSync(file, 'utf8')) : undefined;
  }
}
