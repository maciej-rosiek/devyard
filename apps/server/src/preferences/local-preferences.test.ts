import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { NO_AGENT_TOOLS } from '../domain/agent-tools.ts';
import type { DeclaredProvider } from '../domain/providers.ts';
import type { Team } from '../domain/tenancy.ts';
import { TEST_TEAM } from '../store/testing.ts';
import { localPreferences } from './local-preferences.ts';

const FREE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const servers: { close(): void }[] = [];

afterEach(() => {
  servers.splice(0).forEach((server) => server.close());
});

async function gatewayThatFailsFirst(): Promise<string> {
  let listings = 0;
  const server = createServer((request, response) => {
    request.resume();
    listings += 1;
    if (listings === 1) {
      response.writeHead(503).end('{"error":"try again"}');
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'gpt-test' }, { id: 'gpt-other' }] }));
  });
  servers.push(server);
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the gateway listens on no port');
  }
  return `http://127.0.0.1:${address.port}/v1`;
}

function teamOn(baseUrl: string): Team {
  const declaredProvider: DeclaredProvider = {
    id: 'gateway-openai',
    name: 'Company gateway',
    api: 'openai-completions',
    baseUrl,
    token: { kind: 'none' },
    discover: true,
    modelPrefix: '',
    excludeModels: [],
    discovered: { contextWindow: 200_000, maxTokens: 32_000, reasoning: false, images: false, efforts: [], cost: FREE },
    models: [],
  };
  const profile = {
    name: 'gateway',
    provider: 'gateway-openai',
    default: { model: 'gpt-test', effort: '' },
    fast: { model: '', effort: '' },
    models: [],
    efforts: [],
    declaredProvider,
    tools: NO_AGENT_TOOLS,
    workerVariables: [],
  };
  return { ...TEST_TEAM, settings: { ...TEST_TEAM.settings, agents: [profile], defaultAgent: { profile: 'gateway', model: '', effort: '' } } };
}

describe('the local preferences', () => {
  it('lists the models of a provider again after a listing that failed, and keeps the listing that worked', async () => {
    // given
    const team = teamOn(await gatewayThatFailsFirst());
    const preferences = localPreferences(join(mkdtempSync(join(tmpdir(), 'devyard-preferences-')), 'local.json'), undefined);
    const failed = await preferences.profilesOf(team, 'ada');

    // when
    const listed = await preferences.profilesOf(team, 'ada');
    const cached = await preferences.profilesOf(team, 'ada');

    // then
    expect(failed.map((profile) => profile.models)).toEqual([['gpt-test']]);
    expect(listed.map((profile) => profile.models)).toEqual([['gpt-test', 'gpt-other']]);
    expect(cached).toBe(listed);
  });
});
