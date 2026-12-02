import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Team } from '../domain/tenancy.ts';
import type { Trigger, TriggerState } from '../domain/triggers.ts';
import type { TriggerDependencies } from './deps.ts';
import { createTriggeredItem } from './item-creation.ts';
import { parsedConfig, webhookConfigSchema } from './schemas.ts';
import type { MatchRule } from './schemas.ts';
import { renderTemplate, valueAtPath } from './templates.ts';

const MAX_DEDUPE_ENTRIES = 500;

export const webhookBodySchema = z.record(z.string(), z.unknown());

export type WebhookOutcome =
  | { kind: 'not-found' }
  | { kind: 'unauthorized' }
  | { kind: 'ignored' }
  | { kind: 'duplicate'; itemKey: string }
  | { kind: 'created'; itemKey: string; state: TriggerState };

function sameSecret(expected: string, given: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(given);
  return left.length === right.length && timingSafeEqual(left, right);
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

function ruleMatches(rule: MatchRule, body: unknown): boolean {
  const value = valueAtPath(body, rule.path);
  if (rule.equals !== undefined) {
    return value === rule.equals;
  }
  if (rule.contains !== undefined) {
    return textOf(value).includes(rule.contains);
  }
  return (rule.in ?? []).some((candidate) => candidate === value);
}

export function webhookSecretOf(deps: TriggerDependencies, trigger: Trigger): string {
  const config = parsedConfig(webhookConfigSchema, trigger.config, trigger.name);
  return deps.env[config.secretEnv]?.trim() ?? '';
}

export async function receiveWebhook(
  deps: TriggerDependencies,
  team: Team,
  trigger: Trigger,
  givenSecret: string,
  body: Record<string, unknown>,
): Promise<WebhookOutcome> {
  const config = parsedConfig(webhookConfigSchema, trigger.config, trigger.name);
  const secret = webhookSecretOf(deps, trigger);
  if (secret === '' || !trigger.enabled) {
    return { kind: 'not-found' };
  }
  if (!sameSecret(secret, givenSecret)) {
    return { kind: 'unauthorized' };
  }
  if (!config.match.every((rule) => ruleMatches(rule, body))) {
    return { kind: 'ignored' };
  }
  const valueOf = (path: string) => (path.startsWith('body.') ? valueAtPath(body, path.slice('body.'.length)) : undefined);
  const dedupe = renderTemplate(config.dedupe, valueOf);
  const earlierItemId = dedupe === '' ? undefined : trigger.state.dedupe[dedupe];
  const earlier = earlierItemId === undefined ? undefined : await deps.store.work.item(earlierItemId);
  if (earlier !== undefined && earlier.archived === null) {
    return { kind: 'duplicate', itemKey: earlier.key };
  }
  const item = await createTriggeredItem(deps, team, trigger, {
    title: renderTemplate(config.title, valueOf),
    description: renderTemplate(config.description, valueOf),
    key: renderTemplate(config.key, valueOf),
  });
  const now = deps.now().toISOString();
  const dedupeEntries = dedupe === '' ? trigger.state.dedupe : { ...trigger.state.dedupe, [dedupe]: item.id };
  return {
    kind: 'created',
    itemKey: item.key,
    state: {
      ...trigger.state,
      lastEventAt: now,
      problem: '',
      dedupe: Object.fromEntries(Object.entries(dedupeEntries).slice(-MAX_DEDUPE_ENTRIES)),
    },
  };
}
