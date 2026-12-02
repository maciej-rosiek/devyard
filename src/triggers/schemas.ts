import { z } from 'zod';
import { PULL_REQUEST_EVENTS, TRIGGER_KINDS } from '../domain/triggers.ts';
import type { TriggerKind } from '../domain/triggers.ts';
import { parseCron } from '../shared/cron.ts';

const text = z.string().default('');

const matchValue = z.union([z.string(), z.number(), z.boolean()]);

const matchRuleSchema = z
  .object({ path: z.string().min(1), equals: matchValue.optional(), contains: z.string().optional(), in: z.array(matchValue).optional() })
  .refine((rule) => [rule.equals, rule.contains, rule.in].filter((value) => value !== undefined).length === 1, {
    message: 'a match rule needs exactly one of equals, contains and in',
  });

const cronSchema = z.string().refine((expression) => parseCron(expression) !== undefined, { message: 'not a cron expression with 5 fields' });

const timeZoneSchema = z
  .string()
  .default(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  .refine(
    (zone) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'not a time zone' },
  );

export const scheduleConfigSchema = z.object({
  cron: cronSchema,
  timeZone: timeZoneSchema,
  title: z.string().min(1),
  description: text,
  key: text,
});

export const webhookConfigSchema = z.object({
  secretEnv: z.string().min(1),
  match: z.array(matchRuleSchema).default([]),
  title: z.string().min(1),
  description: text,
  key: text,
  dedupe: text,
});

export const pullRequestConfigSchema = z.object({
  events: z.array(z.enum(PULL_REQUEST_EVENTS)).min(1),
  from: z.array(z.string().min(1)).default([]),
  to: text,
  resetCounters: z.array(z.string().min(1)).default([]),
  pollMinutes: z.number().positive().default(5),
});

export type ScheduleConfig = z.infer<typeof scheduleConfigSchema>;
export type WebhookConfig = z.infer<typeof webhookConfigSchema>;
export type MatchRule = z.infer<typeof matchRuleSchema>;
export type PullRequestConfig = z.infer<typeof pullRequestConfigSchema>;

const configSchemas: Record<TriggerKind, z.ZodType> = {
  schedule: scheduleConfigSchema,
  webhook: webhookConfigSchema,
  'pull-request': pullRequestConfigSchema,
};

export const triggersSeedSchema = z.object({
  triggers: z.array(
    z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
        kind: z.enum(TRIGGER_KINDS),
        workflow: z.string().default(''),
        enabled: z.boolean().default(true),
      })
      .catchall(z.unknown()),
  ),
});

export function configErrorOf(kind: TriggerKind, config: Record<string, unknown>): string | undefined {
  const parsed = configSchemas[kind].safeParse(config);
  return parsed.success ? undefined : parsed.error.issues.map((issue) => `${issue.path.join('.') || kind}: ${issue.message}`).join('; ');
}

export function parsedConfig<T>(schema: z.ZodType<T>, config: Record<string, unknown>, triggerName: string): T {
  const parsed = schema.safeParse(config);
  if (!parsed.success) {
    throw new Error(`the trigger ${triggerName} has a config that Devyard cannot read: ${parsed.error.message}`);
  }
  return parsed.data;
}
