import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Provider } from '@earendil-works/pi-ai';
import { answer, runCommand, scriptedProvider, useTools } from './scripted-provider.ts';
import type { TurnInput } from './scripted-provider.ts';

export const SESSION_AGENT_FLAGS_VARIABLE = 'SESSION_AGENT_FLAGS';

const RELEASE_FILE = 'agent-go';
const STEER_FILE = join('.devyard', 'steer.md');
const RECORD_FILE = 'session-record.md';
const LONG_TASK = 'Starting a long task';
const WAITING_FOR_STEER = 'Waiting for the steer';
const SLOW = /^slow\b/m;

const flags = (process.env[SESSION_AGENT_FLAGS_VARIABLE] ?? '').split(' ');
const contractAt = flags.indexOf('--contract');
const contractOutcome = contractAt === -1 ? null : (flags[contractAt + 1] ?? 'done');
let forgetsResult = flags.includes('--forgets-result');
let resumed: boolean | null = null;
let answeredTurns = 0;

function turn({ prompt, messages }: TurnInput) {
  resumed ??= messages.filter((message) => message.role === 'user').length > 1;
  const slow = SLOW.test(prompt);
  if (slow && !existsSync(RELEASE_FILE)) {
    return existsSync(STEER_FILE)
      ? useTools(WAITING_FOR_STEER, [runCommand('sleep 0.2')])
      : useTools(LONG_TASK, [runCommand(`until [ -f ${RELEASE_FILE} ] || [ -f ${STEER_FILE} ]; do sleep 0.05; done`)]);
  }
  keepRecord(prompt);
  if (prompt.includes('Show it')) {
    mkdirSync(join('.devyard', 'evidence'), { recursive: true });
    writeFileSync(join('.devyard', 'evidence', 'page.png'), 'png');
  }
  if (contractOutcome !== null) {
    return answer(finishContract(prompt, contractOutcome));
  }
  answerIntoReplyFile(prompt);
  return answer(slow ? 'released' : `answered: ${prompt.split('\n')[0] ?? ''}`);
}

function finishContract(prompt: string, outcome: string): string {
  const steer = existsSync(STEER_FILE) ? readFileSync(STEER_FILE, 'utf8') : '';
  appendFileSync('agent-turns.jsonl', `${JSON.stringify({ prompt, resumed, steer })}\n`);
  if (forgetsResult) {
    forgetsResult = false;
    return 'The command runs in the background.';
  }
  writeFileSync(join('.devyard', 'result.json'), JSON.stringify({ outcome, summary: [`session agent: ${prompt.split('\n')[0] ?? ''}`] }));
  return `done: ${outcome}`;
}

function keepRecord(prompt: string): void {
  if (prompt.includes(RECORD_FILE)) {
    appendFileSync(join('.devyard', RECORD_FILE), `- turn: ${prompt.split('\n')[0] ?? ''}\n`);
  }
}

function answerIntoReplyFile(prompt: string): void {
  const replyFile = /(\S+reply\.md)/.exec(prompt)?.[1]?.replaceAll('`', '');
  if (replyFile) {
    answeredTurns += 1;
    writeFileSync(replyFile, `${resumed ? 'resumed' : 'new'} session, turn ${answeredTurns}`);
  }
}

export function createProvider(): Provider {
  return scriptedProvider('session-agent', turn);
}
