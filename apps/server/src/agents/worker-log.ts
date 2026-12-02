import { jsonEvents } from './log-file.ts';
import { firstLine, parsed, sumByModel, toolLine } from './log-report.ts';
import type { LogFormat, LogReport } from './log-report.ts';
import {
  errorLineSchema,
  messageLineSchema,
  rateLimitLineSchema,
  stopLineSchema,
  thinkingLineSchema,
  toolErrorLineSchema,
  toolLineSchema,
  usageLineSchema,
} from './pi-worker/log-lines.ts';

const TOOL_DETAIL_KEYS = ['command', 'path'];
const DONE = 'done';
const WITHIN_LIMITS = /^allowed/;

export const workerLog: LogFormat = {
  sessionKeys: ['sessionId'],
  report(text: string): LogReport {
    const events = jsonEvents(text);
    const responses = events.flatMap((event) => parsed(usageLineSchema, event));
    const limits = events
      .flatMap((event) => parsed(rateLimitLineSchema, event))
      .filter((line) => !WITHIN_LIMITS.test(line.status))
      .map((line) => `rate limit ${line.status}`);
    const errors = events.flatMap((event) => parsed(errorLineSchema, event)).map((line) => line.message);
    const stop = events.flatMap((event) => parsed(stopLineSchema, event)).at(-1);
    const unanswered = stop !== undefined && stop.status !== DONE;
    return {
      usage: sumByModel(
        responses.map(({ model, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, costUsd }) => ({
          model,
          inputTokens,
          outputTokens,
          cacheReadTokens,
          cacheWriteTokens,
          costUsd,
        })),
      ),
      turns: responses.length === 0 ? null : responses.length,
      errors: [...(unanswered ? [`the run ended without an answer: ${stop.reason}`] : []), ...limits, ...errors],
      failed: stop === undefined ? errors.length > 0 : unanswered,
    };
  },
  describe(event: Record<string, unknown>): string[] {
    const message = messageLineSchema.safeParse(event);
    if (message.success) {
      return firstLine(message.data.text);
    }
    const tool = toolLineSchema.safeParse(event);
    if (tool.success) {
      return [toolLine(tool.data.name, tool.data.input, TOOL_DETAIL_KEYS)];
    }
    const thinking = thinkingLineSchema.safeParse(event);
    if (thinking.success) {
      return [thinking.data.tokens === null ? 'Thought' : `Thought: ${thinking.data.tokens} tokens`];
    }
    const toolError = toolErrorLineSchema.safeParse(event);
    if (toolError.success) {
      return [`Failed: ${toolError.data.name}`];
    }
    const error = errorLineSchema.safeParse(event);
    return error.success ? [`Error: ${error.data.message}`] : [];
  },
};
