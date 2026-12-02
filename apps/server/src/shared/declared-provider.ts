import { z } from 'zod';
import { PROVIDER_APIS } from '../domain/providers.ts';
import type { DeclaredModelTraits, DeclaredProvider, ProviderToken } from '../domain/providers.ts';
import { EFFORTS } from '../domain/tenancy.ts';

const traits = {
  contextWindow: z.number(),
  maxTokens: z.number(),
  reasoning: z.boolean(),
  images: z.boolean(),
  efforts: z.array(z.enum(EFFORTS)).default([]),
  cost: z.object({ input: z.number(), output: z.number(), cacheRead: z.number(), cacheWrite: z.number() }),
};

const traitsSchema: z.ZodType<DeclaredModelTraits> = z.object(traits);

export const providerTokenSchema: z.ZodType<ProviderToken> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('env'), env: z.string() }),
  z.object({ kind: z.literal('command'), command: z.array(z.string()).min(1), refreshMinutes: z.number() }),
]);

export const declaredProviderSchema: z.ZodType<DeclaredProvider> = z.object({
  id: z.string(),
  name: z.string(),
  api: z.enum(PROVIDER_APIS),
  baseUrl: z.string(),
  token: providerTokenSchema,
  discover: z.boolean(),
  modelPrefix: z.string(),
  excludeModels: z.array(z.string()).default([]),
  discovered: traitsSchema,
  models: z.array(z.object({ id: z.string(), ...traits })),
});
