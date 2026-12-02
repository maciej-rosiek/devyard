import type { ProviderLoginState } from '../domain/providers.ts';
import { errorMessage } from '../shared/errors.ts';
import { logInToProvider } from './pi-worker/logins.ts';

export interface ProviderLoginSessions {
  start(providerId: string, developerId: string, domain: string): Promise<ProviderLoginState>;
  stateOf(providerId: string, developerId: string): ProviderLoginState;
}

const NO_LOGIN: ProviderLoginState = { state: 'none' };

export function providerLoginSessions(loginsFile: string, onLoggedIn: (developerId: string) => void): ProviderLoginSessions {
  const states = new Map<string, ProviderLoginState>();
  const keyOf = (providerId: string, developerId: string): string => `${providerId}/${developerId}`;
  return {
    stateOf: (providerId, developerId) => states.get(keyOf(providerId, developerId)) ?? NO_LOGIN,
    start(providerId, developerId, domain) {
      const key = keyOf(providerId, developerId);
      const current = states.get(key);
      if (current?.state === 'waiting') {
        return Promise.resolve(current);
      }
      return new Promise((resolve) => {
        const settle = (state: ProviderLoginState): void => {
          states.set(key, state);
          resolve(state);
        };
        logInToProvider(
          providerId,
          loginsFile,
          { developer: developerId, withDefault: false },
          {
            prompt: async ({ type, message }) => {
              if (type !== 'text') {
                throw new Error(`the login asks '${message}', which the settings dialog cannot answer. Run bin/devyard login ${providerId}`);
              }
              return domain;
            },
            notify: (event) => {
              if (event.type === 'device_code') {
                settle({ state: 'waiting', url: event.verificationUri, code: event.userCode });
              }
              if (event.type === 'auth_url') {
                settle({ state: 'waiting', url: event.url, code: '' });
              }
            },
          },
        )
          .then(() => {
            settle({ state: 'done' });
            onLoggedIn(developerId);
          })
          .catch((error: unknown) => settle({ state: 'failed', error: errorMessage(error) }));
      });
    },
  };
}
