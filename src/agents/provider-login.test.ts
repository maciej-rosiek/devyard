import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { LOGINS_FILE_VARIABLE } from '../credentials/index.ts';
import { logInToProvider } from './pi-worker/logins.ts';
import { providerLoginSessions } from './provider-login-sessions.ts';
import { providerModels } from './pi-worker/worker.ts';

const GITHUB_ANSWERS: Record<string, unknown> = {
  'https://github.com/login/device/code': {
    device_code: 'device-1',
    user_code: 'WXYZ-1234',
    verification_uri: 'https://github.com/login/device',
    interval: 1,
    expires_in: 900,
  },
  'https://github.com/login/oauth/access_token': { access_token: 'github-token' },
  'https://api.github.com/copilot_internal/v2/token': {
    token: 'tid=1;proxy-ep=proxy.individual.githubcopilot.com;',
    expires_at: Math.floor(Date.now() / 1000) + 1800,
  },
  'https://api.individual.githubcopilot.com/models': {
    data: [{ id: 'gpt-5.6-terra', model_picker_enabled: true, policy: { state: 'enabled' }, capabilities: { supports: { tool_calls: true } } }],
  },
};

async function githubAnswer(input: RequestInfo | URL): Promise<Response> {
  const url = input instanceof Request ? input.url : input.toString();
  const answer = GITHUB_ANSWERS[url];
  return answer === undefined ? new Response('not found', { status: 404 }) : Response.json(answer);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the login to a provider', () => {
  it('runs the device code login of GitHub Copilot, keeps it in a file of Devyard only its user reads, and the provider is then set up', async () => {
    // given
    const file = join(mkdtempSync(join(tmpdir(), 'devyard-logins-')), 'provider-logins.json');
    vi.stubGlobal('fetch', githubAnswer);
    const shown: string[] = [];

    // when
    await logInToProvider(
      'github-copilot',
      file,
      { developer: '', withDefault: false },
      {
        prompt: async () => '',
        notify: (event) => shown.push(event.type === 'device_code' ? `${event.verificationUri} ${event.userCode}` : event.type),
      },
    );

    // then
    expect(shown).toContain('https://github.com/login/device WXYZ-1234');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8')).default['github-copilot']).toMatchObject({ type: 'oauth', refresh: 'github-token' });
    vi.stubEnv(LOGINS_FILE_VARIABLE, file);
    expect(await providerModels('github-copilot', null)).toMatchObject({ available: true, models: ['gpt-5.6-terra'] });
  });

  it('starts the login of a developer from the settings dialog, shows the device code and saves the login when GitHub confirms it', async () => {
    // given
    const file = join(mkdtempSync(join(tmpdir(), 'devyard-logins-')), 'provider-logins.json');
    vi.stubGlobal('fetch', githubAnswer);
    const loggedIn: string[] = [];
    const sessions = providerLoginSessions(file, (developerId) => loggedIn.push(developerId));

    // when
    const started = await sessions.start('github-copilot', 'ada', '');
    await vi.waitFor(() => expect(sessions.stateOf('github-copilot', 'ada')).toEqual({ state: 'done' }), { timeout: 5_000 });

    // then
    expect(started).toEqual({ state: 'waiting', url: 'https://github.com/login/device', code: 'WXYZ-1234' });
    expect(JSON.parse(readFileSync(file, 'utf8')).developers.ada['github-copilot']).toMatchObject({ type: 'oauth' });
    expect(loggedIn).toEqual(['ada']);
  });
});
