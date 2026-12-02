import type { ProviderLoginState, SettingsResponse } from '@devyard/server/api/contract.ts';
import type { RouteCall } from '../client.ts';

const FIXTURE_LOGIN_MS = 5000;
const FIXTURE_AUTHORIZE_URL = 'https://auth.tracker.example.com/authorize?client_id=devyard';
const logins = new Map<string, ProviderLoginState>();
const mcpServerLogins = new Map<string, ProviderLoginState>();

interface SettingsAccess {
  get(): SettingsResponse;
  set(settings: SettingsResponse): void;
  later(change: () => void, delayMs: number): void;
}

export function providerLoginOf(call: RouteCall): ProviderLoginState {
  return logins.get(call.params.provider ?? '') ?? { state: 'none' };
}

export function mcpServerLoginOf(call: RouteCall): ProviderLoginState {
  return mcpServerLogins.get(call.params.server ?? '') ?? { state: 'none' };
}

export function loginHandlers({ get, set, later }: SettingsAccess): {
  logIn: (call: RouteCall) => void;
  logInToMcpServer: (call: RouteCall) => void;
} {
  return {
    logInToMcpServer: (call) => {
      const server = call.params.server ?? '';
      mcpServerLogins.set(server, { state: 'waiting', url: FIXTURE_AUTHORIZE_URL, code: '' });
      later(() => {
        mcpServerLogins.set(server, { state: 'done' });
        const settings = get();
        set({ ...settings, mcpServers: settings.mcpServers.map((entry) => (entry.name === server ? { ...entry, loggedIn: true } : entry)) });
      }, FIXTURE_LOGIN_MS);
    },
    logIn: (call) => {
      const provider = call.params.provider ?? '';
      logins.set(provider, { state: 'waiting', url: 'https://github.com/login/device', code: 'WXYZ-1234' });
      later(() => {
        logins.set(provider, { state: 'done' });
        const settings = get();
        set({
          ...settings,
          profiles: settings.profiles.map((profile) => (profile.provider === provider ? { ...profile, available: true } : profile)),
        });
      }, FIXTURE_LOGIN_MS);
    },
  };
}
