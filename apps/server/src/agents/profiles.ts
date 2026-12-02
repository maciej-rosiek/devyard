import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { DeclaredProvider } from '../domain/providers.ts';
import type { AgentProfile } from '../domain/tenancy.ts';
import { LOGINS_DEVELOPER_VARIABLE } from '../credentials/index.ts';
import { childEnvironment } from '../shared/child-environment.ts';
import { declaredProviderArgs, devyardWorkerArgs } from '../shared/devyard-worker.ts';

const LIST_TIMEOUT_MS = 60_000;
const execFileAsync = promisify(execFile);

const providerModelsSchema = z.object({
  available: z.boolean(),
  canLogIn: z.boolean(),
  listed: z.boolean(),
  models: z.array(z.string()),
  efforts: z.array(z.string()),
});

type ProviderModels = z.infer<typeof providerModelsSchema>;

const UNKNOWN_PROVIDER: ProviderModels = { available: false, canLogIn: false, listed: false, models: [], efforts: [] };

export interface ProfileAvailability {
  name: string;
  provider: string;
  models: string[];
  efforts: string[];
  available: boolean;
  canLogIn: boolean;
}

export interface ProfileListing {
  profiles: ProfileAvailability[];
  complete: boolean;
}

export async function availableProfiles(profiles: AgentProfile[], developerId: string): Promise<ProfileListing> {
  const providers = new Map(profiles.map((profile) => [profile.provider, profile.declaredProvider]));
  const listed = new Map(
    await Promise.all([...providers].map(async ([provider, declared]) => [provider, await modelsOf(provider, declared, developerId)] as const)),
  );
  const listings = profiles.map((profile) => {
    const { available, canLogIn, models, efforts } = listed.get(profile.provider) ?? UNKNOWN_PROVIDER;
    return {
      name: profile.name,
      provider: profile.provider,
      models: [...new Set([profile.default.model, ...(profile.models.length > 0 ? profile.models : models)])],
      efforts: profile.efforts.length > 0 ? profile.efforts : efforts,
      available,
      canLogIn,
    };
  });
  return { profiles: listings, complete: [...listed.values()].every(({ listed: succeeded }) => succeeded) };
}

async function modelsOf(provider: string, declared: DeclaredProvider | null, developerId: string): Promise<ProviderModels> {
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      devyardWorkerArgs(['models', '--provider', provider, ...declaredProviderArgs(declared)]),
      {
        timeout: LIST_TIMEOUT_MS,
        env: { ...childEnvironment(), [LOGINS_DEVELOPER_VARIABLE]: developerId },
      },
    );
    return providerModelsSchema.parse(JSON.parse(stdout));
  } catch {
    return UNKNOWN_PROVIDER;
  }
}
