import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { ARCHIVE_KINDS, INBOX_STATES, SOURCE_UPDATE_ANSWERS, STEER_MODES } from '../domain/work.ts';
import type { InboxState } from '../domain/work.ts';
import { ANALYTICS_RANGES, RUN_KINDS, RUN_STATES } from './contract.ts';
import type {
  SteerRequest,
  RunsQuery,
  AcceptRequest,
  AcceptSeveralRequest,
  ActionRequest,
  AnalyticsRange,
  ArchiveRequest,
  CreateItemRequest,
  MessageRequest,
  SettingsRequest,
  SourceStatusRequest,
  SourceUpdateRequest,
  SplitRequest,
  ApproveSplitRequest,
  MergeRequest,
  ProviderLoginRequest,
  ScopeRequest,
} from './contract.ts';

const MAX_PARALLEL_ITEMS = 8;

const MAX_ACCEPTED_AT_ONCE = 200;

const text = z.string().max(100_000);

const MAX_ATTACHMENTS = 50;

const attachmentIds = z.array(z.string().min(1).max(100)).max(MAX_ATTACHMENTS).optional();

export const createItemBody: z.ZodType<CreateItemRequest> = z.object({
  title: z.string().trim().min(1).max(300),
  description: text,
  repositories: z.array(z.string().min(1)),
  workflow: z.string().min(1),
  attachments: attachmentIds,
});

const sourceUpdateAnswer = z.enum(SOURCE_UPDATE_ANSWERS).optional();

export const actionBody: z.ZodType<ActionRequest> = z.object({
  sourceUpdate: sourceUpdateAnswer,
  text: text.optional(),
  answers: z.array(z.object({ questionId: z.string(), option: z.string(), note: text })).optional(),
  attachments: attachmentIds,
});

export const messageBody: z.ZodType<MessageRequest> = z
  .object({ text: text.trim(), attachments: attachmentIds })
  .refine((message) => message.text !== '' || (message.attachments ?? []).length > 0, { message: 'Write a text or add an attachment.' });

export const steerBody: z.ZodType<SteerRequest> = z.object({ text: text.trim().min(1), mode: z.enum(STEER_MODES), attachments: attachmentIds });

export const archiveBody: z.ZodType<ArchiveRequest> = z.object({
  kind: z.enum(ARCHIVE_KINDS),
  note: text,
  attachments: attachmentIds,
  sourceUpdate: sourceUpdateAnswer,
});

export const acceptBody: z.ZodType<AcceptRequest> = z.object({
  workflow: z.string().min(1),
  withChildren: z.boolean().optional(),
  sourceUpdate: sourceUpdateAnswer,
});

export const acceptSeveralBody: z.ZodType<AcceptSeveralRequest> = z.object({
  entries: z.array(z.string().min(1)).min(1).max(MAX_ACCEPTED_AT_ONCE),
  workflow: z.string().min(1),
});

export const sourceStatusBody: z.ZodType<SourceStatusRequest> = z.object({ status: z.string().trim().min(1).max(200) });

export const sourceUpdateBody: z.ZodType<SourceUpdateRequest> = z.object({ apply: z.boolean() });

export const splitBody: z.ZodType<SplitRequest> = z.object({ comment: text.transform((value) => value.trim()) });

export const approveSplitBody: z.ZodType<ApproveSplitRequest> = z.object({
  children: z
    .array(z.object({ title: z.string().trim().min(1).max(300), description: text, repositories: z.array(z.string().min(1)).default([]) }))
    .min(2)
    .max(20),
});

export const mergeBody: z.ZodType<MergeRequest> = z.object({
  keys: z.array(z.string().min(1)).min(2).max(20),
  into: z.string().min(1),
  comment: text.transform((value) => value.trim()),
});

export const settingsBody: z.ZodType<SettingsRequest> = z.object({
  agent: z.object({ profile: z.string().min(1), model: z.string(), effort: z.string() }).optional(),
  parallelItems: z.number().int().min(1).max(MAX_PARALLEL_ITEMS).optional(),
});

export const providerLoginBody: z.ZodType<ProviderLoginRequest> = z.object({ domain: z.string().trim().max(300) });

export const inboxStateQuery: z.ZodType<InboxState> = z.enum(INBOX_STATES);

export const runStateQuery: z.ZodType<RunsQuery['state']> = z.enum([...RUN_STATES, 'all']);

export const runKindQuery: z.ZodType<RunsQuery['kind']> = z.enum([...RUN_KINDS, 'all']);

export const runsLimitQuery: z.ZodType<number> = z.coerce.number().int().min(1).max(500);

export const textQuery: z.ZodType<string> = z.string().max(200);

export const maxScoreQuery: z.ZodType<number | null> = z.coerce.number().min(0).max(1).nullable();

export const flagQuery: z.ZodType<boolean> = z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1');

export const analyticsRangeQuery: z.ZodType<AnalyticsRange> = z.enum(ANALYTICS_RANGES);

export async function bodyOf<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const json: unknown = await c.req.json().catch(() => {
    throw new HTTPException(400, { message: 'The body must be JSON.' });
  });
  return valueOf(schema, json, 'body');
}

export function queryOf<T>(c: Context, name: string, schema: z.ZodType<T>, fallback: T): T {
  const value = c.req.query(name);
  return value === undefined || value === '' ? fallback : valueOf(schema, value, `query ${name}`);
}

function valueOf<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HTTPException(400, { message: `The ${where} is not valid: ${z.prettifyError(parsed.error)}` });
  }
  return parsed.data;
}

export const scopeBody: z.ZodType<ScopeRequest> = z.object({ scope: z.string().min(1) });
