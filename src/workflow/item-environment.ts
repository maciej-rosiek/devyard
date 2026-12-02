import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { EnvironmentHooks } from '../domain/sandbox.ts';
import type { Item } from '../domain/work.ts';
import { childEnvironment } from '../shared/child-environment.ts';
import { errorMessage } from '../shared/errors.ts';

const execFileAsync = promisify(execFile);
const ENVIRONMENT_FILE = 'environment.md';
const HOOK_TIMEOUT_MS = 15 * 60_000;

async function runHook(command: string[], cwd: string, item: Item, worktreeDir: string): Promise<string> {
  const [program, ...args] = command;
  if (program === undefined) {
    return '';
  }
  try {
    const env = { ...childEnvironment(), ITEM_KEY: item.key, ITEM_BRANCH: item.branch, ITEM_WORKTREE: worktreeDir };
    return (await execFileAsync(program, args, { cwd, env, timeout: HOOK_TIMEOUT_MS })).stdout;
  } catch (error) {
    const stderr = error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' ? error.stderr.trim() : '';
    throw new Error(`the environment hook ${command.join(' ')} failed: ${stderr || errorMessage(error)}`);
  }
}

export async function environmentUp(hooks: EnvironmentHooks, item: Item, worktreeDir: string, itemDir: string): Promise<void> {
  const file = join(itemDir, ENVIRONMENT_FILE);
  if (hooks.up.length === 0 || existsSync(file)) {
    return;
  }
  const output = await runHook(hooks.up, worktreeDir, item, worktreeDir);
  mkdirSync(itemDir, { recursive: true });
  writeFileSync(file, output.trim() === '' ? 'The environment of this item is up.\n' : output);
}

export async function environmentDown(hooks: EnvironmentHooks, item: Item, itemDir: string): Promise<void> {
  const file = join(itemDir, ENVIRONMENT_FILE);
  if (hooks.down.length === 0 || !existsSync(file)) {
    return;
  }
  await runHook(hooks.down, item.worktreeDir === '' ? itemDir : item.worktreeDir, item, item.worktreeDir);
  rmSync(file, { force: true });
}

export function environmentText(itemDir: string): string {
  const file = join(itemDir, ENVIRONMENT_FILE);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}
