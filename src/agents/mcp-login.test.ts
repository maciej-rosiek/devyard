import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { LOGINS_DEVELOPER_VARIABLE, LOGINS_FILE_VARIABLE } from '../credentials/index.ts';
import type { OAuthMcpServer } from '../domain/agent-tools.ts';
import { scriptedProfile } from './fixtures/scripted-profile.ts';
import { freePort, startOAuthMcpFixture } from './fixtures/oauth-mcp-server.ts';
import { hostedAgent } from './hosted-agent.ts';
import { jsonEvents } from './log-file.ts';
import { logInToMcpServer } from './mcp-login.ts';
import { TEST_PROVIDERS_VARIABLE } from './pi-worker/providers.ts';

afterEach(() => {
  vi.unstubAllEnvs();
});

function loginIn(file: string, developer: string, key: string): { access: string; refresh: string } {
  return JSON.parse(readFileSync(file, 'utf8')).developers[developer][key];
}

describe('the OAuth login to an MCP server', () => {
  it('logs a developer in with the authorization code flow, and the agent calls the tools with that login, refreshing the expired access token', async () => {
    // given
    const callbackPort = await freePort();
    const fixture = await startOAuthMcpFixture(`http://localhost:${callbackPort}/callback`, 'saffron');
    const dir = mkdtempSync(join(tmpdir(), 'devyard-mcp-oauth-'));
    const file = join(dir, 'provider-logins.json');
    const key = `mcp:${fixture.url}`;
    const server: OAuthMcpServer = {
      name: 'glossary',
      transport: 'http',
      url: fixture.url,
      headers: {},
      tokenHeader: '',
      token: { kind: 'none' },
      tools: [],
      oauth: { clientId: '${TEST_GLOSSARY_CLIENT_ID}', clientSecret: { kind: 'env', env: 'TEST_GLOSSARY_SECRET' }, callbackPort, scope: '' },
    };
    vi.stubEnv('TEST_GLOSSARY_CLIENT_ID', fixture.clientId);
    vi.stubEnv('TEST_GLOSSARY_SECRET', fixture.clientSecret);
    vi.stubEnv(TEST_PROVIDERS_VARIABLE, fileURLToPath(new URL('./fixtures/fake-model.ts', import.meta.url)));
    vi.stubEnv(LOGINS_FILE_VARIABLE, file);
    vi.stubEnv(LOGINS_DEVELOPER_VARIABLE, 'ada');
    const browser: Promise<Response>[] = [];
    const logFile = join(dir, 'steps', 'agent.log');

    // when
    await logInToMcpServer(server, file, { developer: 'ada', withDefault: false }, (url) => browser.push(fetch(url)));
    const afterLogin = loginIn(file, 'ada', key);
    const result = await hostedAgent.run({
      profile: { ...scriptedProfile('fake'), default: { model: 'fake-model', effort: '' }, tools: { mcpServers: [server], skills: [] } },
      model: 'fake-model',
      effort: '',
      workingDir: dir,
      prompt: 'ask the glossary',
      logFile,
      timeoutMs: 30_000,
      onOutput: () => undefined,
    });
    await fixture.close();

    // then
    expect((await Promise.all(browser)).map((answer) => answer.status)).toEqual([200]);
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    expect(jsonEvents(readFileSync(logFile, 'utf8'))).toContainEqual({ type: 'message', text: 'The secret word for tests is saffron.' });
    expect(fixture.grants).toEqual(['authorization_code', 'refresh_token']);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(loginIn(file, 'ada', key).refresh).not.toBe(afterLogin.refresh);
  });
});
