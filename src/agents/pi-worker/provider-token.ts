import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ProviderToken } from '../../domain/providers.ts';
import { errorMessage } from '../../shared/errors.ts';

const execFileAsync = promisify(execFile);
const COMMAND_TIMEOUT_MS = 60_000;
const MINUTE_MS = 60_000;

export interface TokenSource {
  current(signal?: AbortSignal): Promise<string | undefined>;
  renewed(signal?: AbortSignal): Promise<string | undefined>;
}

export function tokenSource(token: ProviderToken, owner: string, now: () => number = Date.now): TokenSource {
  if (token.kind === 'none') {
    return { current: async () => undefined, renewed: async () => undefined };
  }
  if (token.kind === 'env') {
    const read = async () => process.env[token.env] || undefined;
    return { current: read, renewed: read };
  }
  let cached: { value: string; at: number } | undefined;
  let running: Promise<string> | undefined;
  const run = (signal?: AbortSignal): Promise<string> => {
    running ??= runTokenCommand(token.command, owner, signal)
      .then((value) => {
        cached = { value, at: now() };
        return value;
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
  return {
    current: async (signal) => (cached !== undefined && now() - cached.at < token.refreshMinutes * MINUTE_MS ? cached.value : run(signal)),
    renewed: (signal) => {
      cached = undefined;
      return run(signal);
    },
  };
}

async function runTokenCommand([program = '', ...args]: string[], owner: string, signal?: AbortSignal): Promise<string> {
  try {
    const { stdout } = await execFileAsync(program, args, { timeout: COMMAND_TIMEOUT_MS, signal });
    const value = stdout.trim();
    if (value === '') {
      throw new Error('it printed no token');
    }
    return value;
  } catch (error) {
    throw new Error(`the token command of ${owner} failed: ${errorMessage(error)}`);
  }
}
