import type { AuthInteraction, Models } from '@earendil-works/pi-ai';
import { fileLoginStore, LOGINS_DEVELOPER_VARIABLE, LOGINS_FILE_VARIABLE } from '../../credentials/index.ts';
import type { LoginScope, ProviderLoginStore } from '../../credentials/index.ts';
import { modelsWith } from './providers.ts';

const REFUSED_LOGINS: Record<string, string> = {
  anthropic:
    'the terms of Anthropic allow a Claude plan only in Claude Code and the apps of Anthropic. Use the provider claude-code, or an API key in ANTHROPIC_API_KEY',
  'claude-code': 'the provider claude-code uses the login of the claude CLI. Run claude auth login',
};

export function hasLogin(models: Models, providerId: string): boolean {
  return REFUSED_LOGINS[providerId] === undefined && models.getProvider(providerId)?.auth.oauth !== undefined;
}

export function workerLoginStore(): ProviderLoginStore | undefined {
  const file = process.env[LOGINS_FILE_VARIABLE] ?? '';
  return file === '' ? undefined : fileLoginStore(file, { developer: process.env[LOGINS_DEVELOPER_VARIABLE] ?? '', withDefault: true });
}

export async function logInToProvider(providerId: string, file: string, scope: LoginScope, interaction: AuthInteraction): Promise<void> {
  const refusal = REFUSED_LOGINS[providerId];
  if (refusal !== undefined) {
    throw new Error(refusal);
  }
  const models = await modelsWith(providerId, { declared: null, credentials: fileLoginStore(file, scope) });
  if (!hasLogin(models, providerId)) {
    throw new Error(`the provider ${providerId} has no login. ${loginProvidersText(models.getProviders())}`);
  }
  await models.login(providerId, 'oauth', interaction);
}

export async function logOutOfProvider(providerId: string, file: string, scope: LoginScope): Promise<void> {
  const models = await modelsWith(providerId, { declared: null, credentials: fileLoginStore(file, scope) });
  await models.logout(providerId);
}

function loginProvidersText(providers: readonly { id: string; auth: { oauth?: unknown } }[]): string {
  return `A login exists for: ${providers
    .filter((provider) => provider.auth.oauth !== undefined)
    .map((provider) => provider.id)
    .join(', ')}`;
}
