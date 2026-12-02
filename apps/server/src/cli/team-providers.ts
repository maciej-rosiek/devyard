import { z } from 'zod';
import { workerVariablesOf } from '../domain/agent-tools.ts';
import { DEFAULT_TOKEN_REFRESH_MINUTES, PROVIDER_APIS } from '../domain/providers.ts';
import type { DeclaredModelTraits, DeclaredProvider } from '../domain/providers.ts';
import { EFFORTS } from '../domain/tenancy.ts';
import type { AgentProfile, Effort } from '../domain/tenancy.ts';

const DISCOVER = 'discover';

const ANTHROPIC_MESSAGES = 'anthropic-messages';

const BUDGET_OF_HIGH: Effort[] = ['xhigh', 'max'];

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const costSchema = z.object({
  input: z.number().min(0).default(0),
  output: z.number().min(0).default(0),
  cacheRead: z.number().min(0).default(0),
  cacheWrite: z.number().min(0).default(0),
});

const effortsSchema = z.array(z.enum(EFFORTS));

const modelSchema = z.object({
  id: z.string().min(1),
  contextWindow: z.number().int().positive().optional(),
  maxTokens: z.number().int().positive().optional(),
  reasoning: z.boolean().optional(),
  images: z.boolean().optional(),
  efforts: effortsSchema.optional(),
  cost: costSchema.optional(),
});

export const tokenSchema = z.union([
  z.object({ command: z.array(z.string().min(1)).min(1), refreshMinutes: z.number().positive().default(DEFAULT_TOKEN_REFRESH_MINUTES) }),
  z.object({ env: z.string().regex(/^[A-Z_][A-Z0-9_]*$/, 'use the name of an environment variable') }),
]);

function isRegularExpression(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

const providerFieldsSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'use lower case letters, digits and dashes'),
  name: z.string().default(''),
  api: z.enum(PROVIDER_APIS),
  baseUrl: z.url(),
  token: tokenSchema.optional(),
  models: z.union([z.literal(DISCOVER), z.array(z.union([z.string().min(1), modelSchema])).min(1)]),
  modelPrefix: z.string().default(''),
  excludeModels: z.array(z.string().refine(isRegularExpression, 'use a regular expression')).default([]),
  contextWindow: z.number().int().positive().default(200_000),
  maxTokens: z.number().int().positive().default(32_000),
  reasoning: z.boolean().default(true),
  images: z.boolean().default(false),
  efforts: effortsSchema.default([]),
  cost: costSchema.default(ZERO_COST),
});

export const providerSchema = providerFieldsSchema.refine(
  (entry) => entry.api !== ANTHROPIC_MESSAGES || !effortsOf(entry).some((effort) => BUDGET_OF_HIGH.includes(effort)),
  { message: 'anthropic-messages sends the thinking budget of high for xhigh and max, so leave them out of efforts', path: ['efforts'] },
);

function effortsOf(entry: z.infer<typeof providerFieldsSchema>): Effort[] {
  const ofModels = entry.models === DISCOVER ? [] : entry.models.flatMap((model) => (typeof model === 'string' ? [] : (model.efforts ?? [])));
  return [...entry.efforts, ...ofModels];
}

type ProviderEntry = z.infer<typeof providerSchema>;

export const providersSchema = z
  .array(providerSchema)
  .default([])
  .refine((providers) => new Set(providers.map((provider) => provider.id)).size === providers.length, {
    message: 'two providers have the same id',
  });

export function declaredProviderOf(entry: ProviderEntry): DeclaredProvider {
  const discovered: DeclaredModelTraits = {
    contextWindow: entry.contextWindow,
    maxTokens: entry.maxTokens,
    reasoning: entry.reasoning,
    images: entry.images,
    efforts: entry.efforts,
    cost: entry.cost,
  };
  return {
    id: entry.id,
    name: entry.name === '' ? entry.id : entry.name,
    api: entry.api,
    baseUrl: entry.baseUrl.replace(/\/+$/, ''),
    token: tokenOf(entry.token),
    discover: entry.models === DISCOVER,
    modelPrefix: entry.modelPrefix,
    excludeModels: entry.excludeModels,
    discovered,
    models:
      entry.models === DISCOVER
        ? []
        : entry.models.map((model) => (typeof model === 'string' ? { id: model, ...discovered } : { ...discovered, ...model })),
  };
}

export function tokenOf(token: z.infer<typeof tokenSchema> | undefined): DeclaredProvider['token'] {
  if (token === undefined) {
    return { kind: 'none' };
  }
  return 'env' in token ? { kind: 'env', env: token.env } : { kind: 'command', command: token.command, refreshMinutes: token.refreshMinutes };
}

export function withDeclaredProviders(
  agents: Omit<AgentProfile, 'declaredProvider' | 'workerVariables'>[],
  providers: ProviderEntry[],
  workerVariables: string[],
): AgentProfile[] {
  const declared = providers.map(declaredProviderOf);
  return agents.map((agent) => ({
    ...agent,
    declaredProvider: declared.find((provider) => provider.id === agent.provider) ?? null,
    workerVariables: workerVariablesOf(declared, agent.tools, workerVariables),
  }));
}
