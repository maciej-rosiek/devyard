import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { errorMessage } from './errors.ts';

const COMMAND_TIMEOUT_MS = 15_000;
const LONG_COMMAND_TIMEOUT_MS = 10 * 60_000;
const MAX_BUFFER = 64 * 1024 * 1024;
const execFileAsync = promisify(execFile);

export async function outputOf(program: string, args: string[], cwd?: string): Promise<string> {
  try {
    return (await execFileAsync(program, args, { cwd, timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_BUFFER })).stdout.trimEnd();
  } catch (error) {
    const stdout = error instanceof Error && 'stdout' in error ? error.stdout : '';
    return typeof stdout === 'string' ? stdout.trimEnd() : '';
  }
}

export async function run(program: string, args: string[], cwd?: string): Promise<string> {
  try {
    return (await execFileAsync(program, args, { cwd, timeout: LONG_COMMAND_TIMEOUT_MS, maxBuffer: MAX_BUFFER })).stdout;
  } catch (error) {
    const stderr = error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' ? error.stderr.trim() : '';
    const message = errorMessage(error);
    throw new Error(`${program} ${args.join(' ')} failed: ${stderr || message}`);
  }
}

export async function succeeds(program: string, args: string[], cwd?: string): Promise<boolean> {
  try {
    await execFileAsync(program, args, { cwd, timeout: COMMAND_TIMEOUT_MS });
    return true;
  } catch {
    return false;
  }
}

export function lines(text: string): string[] {
  return text.split('\n').filter((line) => line !== '');
}
