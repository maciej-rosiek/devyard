import { delimiter, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CredentialStore, MutableModels, Provider } from '@earendil-works/pi-ai';
import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import { z } from 'zod';
import type { DeclaredProvider } from '../../domain/providers.ts';
import { declaredProvider } from './declared-provider.ts';

export const TEST_PROVIDERS_VARIABLE = 'AGENT_TEST_PROVIDERS';

interface ProviderModule {
  specifier: string;
  factory: string;
  unlistedModels?: string[];
}

export interface ProviderSetup {
  declared: DeclaredProvider | null;
  credentials?: CredentialStore;
}

const ADDED_PROVIDERS: Record<string, ProviderModule> = {
  'claude-code': { specifier: '@earendil-works/pi-claude-code/provider', factory: 'createClaudeCodeProvider', unlistedModels: ['default'] },
};

const TEST_PROVIDER_FACTORY = 'createProvider';

const functionSchema = z.custom<() => unknown>((value) => typeof value === 'function');

const providerShapeSchema = z.object({ id: z.string(), getModels: functionSchema });

const providerSchema = z.custom<Provider>((value) => providerShapeSchema.safeParse(value).success);

export async function modelsWith(providerId: string, { declared, credentials }: ProviderSetup): Promise<MutableModels> {
  const models = builtinModels(credentials === undefined ? {} : { credentials });
  const added = ADDED_PROVIDERS[providerId];
  const providers = await Promise.all([...(added === undefined || declared !== null ? [] : [loadProvider(added)]), ...testProviders()]);
  providers.forEach((provider) => models.setProvider(provider));
  if (declared !== null) {
    models.setProvider(declaredProvider(declared));
  }
  if (models.getProvider(providerId) === undefined) {
    throw new Error(`Devyard has no model provider '${providerId}'. It has: ${providerIds(models).join(', ')}`);
  }
  return models;
}

export function isListedModel(providerId: string, modelId: string): boolean {
  return !(ADDED_PROVIDERS[providerId]?.unlistedModels ?? []).includes(modelId);
}

export async function knownProviderIds(): Promise<string[]> {
  const models = builtinModels();
  (await Promise.all(testProviders())).forEach((provider) => models.setProvider(provider));
  return providerIds(models);
}

function providerIds(models: MutableModels): string[] {
  return [...new Set([...Object.keys(ADDED_PROVIDERS), ...models.getProviders().map((provider) => provider.id)])];
}

function testProviders(): Promise<Provider>[] {
  return (process.env[TEST_PROVIDERS_VARIABLE] ?? '')
    .split(delimiter)
    .filter((file) => file !== '')
    .map((file) => loadProvider({ specifier: pathToFileURL(resolve(file)).href, factory: TEST_PROVIDER_FACTORY }));
}

async function loadProvider({ specifier, factory }: ProviderModule): Promise<Provider> {
  const exported: Record<string, unknown> = await import(specifier);
  const create = functionSchema.safeParse(exported[factory]);
  if (!create.success) {
    throw new Error(`the provider module ${specifier} exports no function '${factory}'`);
  }
  const provider = providerSchema.safeParse(await create.data());
  if (!provider.success) {
    throw new Error(`'${factory}' of the provider module ${specifier} returns no pi-ai provider`);
  }
  return provider.data;
}
