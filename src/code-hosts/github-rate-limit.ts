import { z } from 'zod';
import { errorMessage, RateLimitError } from '../shared/errors.ts';
import type { RunGh } from './github-pull-requests.ts';

const RATE_LIMITED = /rate limit/i;

const rateLimitSchema = z.object({
  resources: z.record(z.string(), z.object({ remaining: z.number(), reset: z.number() })),
});

async function resetAtOf(runGh: RunGh): Promise<string | null> {
  try {
    const parsed = rateLimitSchema.safeParse(JSON.parse(await runGh(['api', 'rate_limit'])));
    if (!parsed.success) {
      return null;
    }
    const resets = Object.values(parsed.data.resources)
      .filter((resource) => resource.remaining === 0)
      .map((resource) => resource.reset);
    return resets.length === 0 ? null : new Date(Math.max(...resets) * 1000).toISOString();
  } catch {
    return null;
  }
}

export function withRateLimit(runGh: RunGh): RunGh {
  return async (args) => {
    try {
      return await runGh(args);
    } catch (error) {
      const message = errorMessage(error);
      if (!RATE_LIMITED.test(message)) {
        throw error;
      }
      throw new RateLimitError(message, await resetAtOf(runGh));
    }
  };
}
