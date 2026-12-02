import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Provider } from '@earendil-works/pi-ai';
import { answer, runCommand, scriptedProvider, useTools, writeFile } from '../../apps/server/src/agents/fixtures/scripted-provider.ts';
import type { TurnInput } from '../../apps/server/src/agents/fixtures/scripted-provider.ts';
import type { AgentRow } from './config.ts';

interface LinearIssue {
  identifier: string;
  title: string;
  status: string;
  description: string;
}

const WAIT_LIMIT_MS = 10 * 60_000;
const COMMIT_IN_EACH_CHECKOUT =
  'for checkout in repos/*/; do (cd "$checkout" && echo built > built.txt && git add built.txt && git commit --quiet --allow-empty -m "Build the change"); done';

const env = (name: string): string => process.env[name] ?? '';

function outputFileOf(text: string): string {
  return /Write the file `([^`]+)`/.exec(text)?.[1] ?? '';
}

function readLinear(): { issues: LinearIssue[] } {
  return JSON.parse(readFileSync(env('E2E_LINEAR'), 'utf8'));
}

function linearIssueView(issue: LinearIssue): Record<string, unknown> {
  return {
    identifier: issue.identifier,
    url: `https://linear.app/acme/issue/${issue.identifier}`,
    title: issue.title,
    status: issue.status,
    assignee: '',
    priority: '',
    estimate: '',
    labels: [],
    project: '',
    createdBy: 'ada',
    createdAt: '2026-11-11T10:00:00Z',
    updatedAt: '2026-11-11T10:00:00Z',
    dueDate: '',
  };
}

function linearWrites(prompt: string): { path: string; content: string }[] | undefined {
  const output = outputFileOf(prompt);
  if (prompt.startsWith('# Devyard: list the issues of a Linear team')) {
    return [
      {
        path: output,
        content: JSON.stringify({ viewer: 'Ada', viewerEmail: 'ada@example.invalid', issues: readLinear().issues.map(linearIssueView) }),
      },
    ];
  }
  if (prompt.startsWith('# Devyard: read a Linear issue')) {
    const identifier = /read the issue (\S+):/.exec(prompt)?.[1] ?? '';
    const issue = readLinear().issues.find((candidate) => candidate.identifier === identifier);
    const view = issue
      ? { ...linearIssueView(issue), description: issue.description, parentIdentifier: '', parentTitle: '', attachments: [], comments: [] }
      : { missing: true };
    return [{ path: output, content: JSON.stringify(view) }];
  }
  if (prompt.startsWith('# Devyard: update a Linear issue')) {
    const identifier = /update the Linear issue (\S+):/.exec(prompt)?.[1] ?? '';
    const status = /Set the status to "([^"]+)"/.exec(prompt)?.[1];
    const issues = readLinear().issues.map((issue) => (issue.identifier === identifier && status ? { ...issue, status } : issue));
    return [
      { path: env('E2E_LINEAR'), content: JSON.stringify({ issues }) },
      { path: output, content: JSON.stringify({ done: true }) },
    ];
  }
  return undefined;
}

function contractWrites(row: AgentRow): { path: string; content: string }[] {
  const questions =
    row.asks === ''
      ? []
      : [
          {
            path: '.devyard/questions.json',
            content: JSON.stringify([
              {
                id: 'Q1',
                title: row.asks,
                question: row.asks,
                options: [
                  { key: 'a', text: 'The first choice.' },
                  { key: 'b', text: 'The second choice.' },
                ],
                recommended: 'a',
                confidence: 0.6,
                why: 'The fake agent always picks the first.',
              },
            ]),
          },
          { path: '.devyard/message.md', content: `**Q1. ${row.asks}**` },
        ];
  const result = {
    outcome: row.outcome,
    summary: [`fake agent: ${row.outcome}`],
    reviewPoints: [],
    reason: '',
    expectedRounds: row.asks === '' ? 0 : 1,
    questions: row.asks === '' ? 0 : 1,
    repositories: row.outcome === 'spec-ready' ? ['acme-web'] : [],
    title: row.title,
    split:
      row.splits === ''
        ? []
        : row.splits.split(';').map((title) => ({ title: title.trim(), description: `The work of ${title.trim()}.`, repositories: [] })),
  };
  return [...questions, { path: '.devyard/result.json', content: JSON.stringify(result) }];
}

async function waitForRelease(name: string, round: string): Promise<void> {
  const pidFile = join(env('E2E_PIDS'), `${name}-${round}.pid`);
  if (existsSync(pidFile)) {
    return;
  }
  mkdirSync(env('E2E_PIDS'), { recursive: true });
  writeFileSync(pidFile, String(process.pid));
  const until = Date.now() + WAIT_LIMIT_MS;
  while (!existsSync(`${pidFile}.release`) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function answerTheTurn(prompt: string): string {
  const said = /The person wrote:\n\n(.*)/.exec(prompt)?.[1] ?? 'the brief';
  mkdirSync('.devyard', { recursive: true });
  appendFileSync(join('.devyard', 'session-record.md'), `- decided: ${said}\n`);
  const reply = `fake agent answers: ${said}`;
  if (prompt.includes('reply.md')) {
    writeFileSync(join('.devyard', 'reply.md'), reply);
  }
  return reply;
}

async function turn({ prompt, toolsDone }: TurnInput) {
  if (toolsDone) {
    return answer('The scripted model is done.');
  }
  const linear = linearWrites(prompt);
  if (linear !== undefined) {
    return useTools(
      'Answering for Linear',
      linear.map(({ path, content }) => writeFile(path, content)),
    );
  }
  if (prompt.includes('session-record.md')) {
    return answer(answerTheTurn(prompt));
  }
  const [, name = '', round = '0'] = /^prompt:(\S+) round:(\d+)/.exec(prompt) ?? [];
  const rows: AgentRow[] = JSON.parse(readFileSync(env('E2E_SCENARIO'), 'utf8'));
  const row = rows.find((candidate) => candidate.prompt === name && candidate.round === Number(round));
  if (!row) {
    return answer(`the scenario has no row for ${name} round ${round}`);
  }
  if (row.waits) {
    await waitForRelease(name, round);
  }
  return useTools(`Working on ${name} round ${round}`, [
    ...(row.writes ? [runCommand(COMMIT_IN_EACH_CHECKOUT)] : []),
    ...contractWrites(row).map(({ path, content }) => writeFile(path, content)),
  ]);
}

export function createProvider(): Provider {
  return scriptedProvider('scripted', turn);
}
