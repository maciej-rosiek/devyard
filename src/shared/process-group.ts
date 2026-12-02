import { execFile } from 'node:child_process';
import { hostname } from 'node:os';
import { promisify } from 'node:util';
import type { AgentProcess } from '../domain/steps.ts';

const execFileAsync = promisify(execFile);
const PS_TIMEOUT_MS = 5_000;
const CHECK_EVERY_MS = 100;

export type GroupCheck = 'gone' | 'ours' | 'not-ours' | 'elsewhere' | 'unknown';

export interface StopTimes {
  graceMs: number;
  killWaitMs: number;
}

export async function leaderStartOf(pid: number): Promise<string> {
  try {
    const { stdout } = await execFileAsync('ps', ['-o', 'lstart=', '-p', String(pid)], { timeout: PS_TIMEOUT_MS });
    return stdout.trim();
  } catch {
    return '';
  }
}

export async function agentProcessOf(pid: number): Promise<AgentProcess> {
  return { group: pid, host: hostname(), leaderStart: await leaderStartOf(pid) };
}

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : '';
}

function probe(pid: number): 'alive' | 'gone' | 'unknown' {
  try {
    process.kill(pid, 0);
    return 'alive';
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ESRCH') {
      return 'gone';
    }
    return code === 'EPERM' ? 'alive' : 'unknown';
  }
}

export async function leaderGone({ group, leaderStart }: AgentProcess): Promise<boolean> {
  if (probe(group) === 'gone') {
    return true;
  }
  const start = leaderStart === '' ? '' : await leaderStartOf(group);
  return start !== '' && start !== leaderStart;
}

export async function checkGroup(agent: AgentProcess): Promise<GroupCheck> {
  if (agent.host !== hostname()) {
    return 'elsewhere';
  }
  const group = probe(-agent.group);
  if (group !== 'alive') {
    return group;
  }
  if (probe(agent.group) !== 'alive') {
    return 'ours';
  }
  if (agent.leaderStart === '') {
    return 'unknown';
  }
  return (await leaderStartOf(agent.group)) === agent.leaderStart ? 'ours' : 'not-ours';
}

function signalGroup(group: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-group, signal);
  } catch {
    return;
  }
}

async function goneWithin(group: number, waitMs: number): Promise<boolean> {
  const until = Date.now() + waitMs;
  while (probe(-group) !== 'gone') {
    if (Date.now() >= until) {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
  }
  return true;
}

export async function stopGroup(group: number, times: StopTimes): Promise<boolean> {
  signalGroup(group, 'SIGTERM');
  if (await goneWithin(group, times.graceMs)) {
    return true;
  }
  signalGroup(group, 'SIGKILL');
  return goneWithin(group, times.killWaitMs);
}

export function killGroupNow(group: number): void {
  signalGroup(group, 'SIGKILL');
}
