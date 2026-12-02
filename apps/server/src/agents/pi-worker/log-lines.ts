import { z } from 'zod';
import { toolInputSchema } from '../log-report.ts';
import { sessionCommandSchema } from './control-file.ts';

export const sessionLineSchema = z.object({ type: z.literal('session'), sessionId: z.string(), resumed: z.boolean() });

export const messageLineSchema = z.object({ type: z.literal('message'), text: z.string() });

export const toolLineSchema = z.object({ type: z.literal('tool'), name: z.string(), input: toolInputSchema });

export const toolErrorLineSchema = z.object({ type: z.literal('tool-error'), name: z.string(), text: z.string() });

export const usageLineSchema = z.object({
  type: z.literal('usage'),
  model: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number(),
  costUsd: z.number(),
});

export const thinkingLineSchema = z.object({ type: z.literal('thinking'), model: z.string(), tokens: z.number().nullable() });

export const rateLimitLineSchema = z.object({ type: z.literal('rate-limit'), status: z.string(), resetsAt: z.number().nullable() });

export const stopLineSchema = z.object({
  type: z.literal('stop'),
  id: z.string().nullable().catch(null),
  status: z.enum(['done', 'unanswered']),
  reason: z.string(),
});

export const acceptedLineSchema = z.object({ type: z.literal('control'), id: z.string(), command: sessionCommandSchema });

export const turnLineSchema = z.object({ type: z.literal('turn'), id: z.string().nullable(), origin: z.enum(['prompt', 'steer']) });

export const steeredLineSchema = z.object({ type: z.literal('steered'), id: z.string() });

export const idleLineSchema = z.object({ type: z.literal('idle') });

export const exitLineSchema = z.object({ type: z.literal('exit'), code: z.number(), end: z.enum(['close', 'idle', 'error']) });

export const errorLineSchema = z.object({ type: z.literal('error'), message: z.string() });

export type WorkerLine =
  | z.infer<typeof sessionLineSchema>
  | z.infer<typeof messageLineSchema>
  | z.infer<typeof toolLineSchema>
  | z.infer<typeof toolErrorLineSchema>
  | z.infer<typeof usageLineSchema>
  | z.infer<typeof thinkingLineSchema>
  | z.infer<typeof rateLimitLineSchema>
  | z.infer<typeof stopLineSchema>
  | z.infer<typeof acceptedLineSchema>
  | z.infer<typeof turnLineSchema>
  | z.infer<typeof steeredLineSchema>
  | z.infer<typeof idleLineSchema>
  | z.infer<typeof exitLineSchema>
  | z.infer<typeof errorLineSchema>;
