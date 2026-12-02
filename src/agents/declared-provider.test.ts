import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { DeclaredProvider } from '../domain/providers.ts';
import { NO_AGENT_TOOLS } from '../domain/agent-tools.ts';
import type { AgentProfile } from '../domain/tenancy.ts';
import { hostedAgent } from './hosted-agent.ts';
import { providerModels } from './pi-worker/worker.ts';

const tokenCommand = fileURLToPath(new URL('./fixtures/numbered-token.ts', import.meta.url));
const FREE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const servers: { close(): void }[] = [];

afterEach(() => {
  servers.splice(0).forEach((server) => server.close());
  vi.unstubAllGlobals();
});

function sse(chunks: unknown[]): string {
  return [...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`), 'data: [DONE]\n\n'].join('');
}

async function gateway(acceptedToken: string): Promise<{ baseUrl: string; requests: string[] }> {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const authorized = request.headers.authorization === `Bearer ${acceptedToken}`;
    requests.push(`${request.method} ${request.url} ${authorized ? 200 : 401}`);
    request.resume();
    if (!authorized) {
      response.writeHead(401).end('{"error":"expired token"}');
    } else if (request.url === '/v1/models') {
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ data: [{ id: 'openai/gpt-test' }, { id: 'gemini/other' }] }));
    } else {
      const chunk = { id: 'answer', object: 'chat.completion.chunk', created: 0, model: 'openai/gpt-test' };
      response.writeHead(200, { 'content-type': 'text/event-stream' }).end(
        sse([
          { ...chunk, choices: [{ index: 0, delta: { role: 'assistant', content: 'Hello from the gateway' }, finish_reason: null }] },
          {
            ...chunk,
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
          },
        ]),
      );
    }
  });
  servers.push(server);
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the gateway listens on no port');
  }
  return { baseUrl: `http://127.0.0.1:${address.port}/v1`, requests };
}

function gatewayProfile(baseUrl: string, counterFile: string): AgentProfile {
  const declaredProvider: DeclaredProvider = {
    id: 'gateway-openai',
    name: 'Company gateway',
    api: 'openai-completions',
    baseUrl,
    token: { kind: 'command', command: [process.execPath, tokenCommand, counterFile], refreshMinutes: 50 },
    discover: true,
    modelPrefix: 'openai/',
    excludeModels: [],
    discovered: { contextWindow: 200_000, maxTokens: 32_000, reasoning: false, images: false, cost: FREE },
    models: [],
  };
  return {
    name: 'gateway',
    provider: 'gateway-openai',
    default: { model: 'openai/gpt-test', effort: '' },
    fast: { model: '', effort: '' },
    models: [],
    efforts: [],
    declaredProvider,
    tools: NO_AGENT_TOOLS,
    workerVariables: [],
  };
}

describe('a provider that a team declares', () => {
  it('discovers its models and answers through a gateway, with a token from a command that runs again after a 401', async () => {
    // given
    const dir = mkdtempSync(join(tmpdir(), 'devyard-gateway-'));
    const { baseUrl, requests } = await gateway('token-2');
    const profile = gatewayProfile(baseUrl, join(dir, 'issued-tokens'));

    // when
    const result = await hostedAgent.run({
      profile,
      model: 'openai/gpt-test',
      effort: '',
      workingDir: dir,
      prompt: 'say hello',
      logFile: join(dir, 'steps', 'agent.log'),
      timeoutMs: 20_000,
      onOutput: () => undefined,
    });

    // then
    expect(result).toMatchObject({ exitCode: 0, failure: null });
    expect(hostedAgent.activity(join(dir, 'steps', 'agent.log'))).toContain('Hello from the gateway');
    expect(requests).toEqual(['GET /v1/models 401', 'GET /v1/models 200', 'POST /v1/chat/completions 200']);
  });

  it('leaves out the discovered models that match an exclude pattern after the prefix', async () => {
    // given
    const listed = ['openai/gpt-test', 'openai/text-embedding-3-large', 'openai/gpt-image-1', 'gemini/other'];
    vi.stubGlobal('fetch', async () => Response.json({ data: listed.map((id) => ({ id })) }));
    const declared: DeclaredProvider = {
      id: 'gateway-openai',
      name: 'Company gateway',
      api: 'openai-completions',
      baseUrl: 'https://llm-gateway.example.invalid/v1',
      token: { kind: 'none' },
      discover: true,
      modelPrefix: 'openai/',
      excludeModels: ['embedding', '^gpt-image'],
      discovered: { contextWindow: 200_000, maxTokens: 32_000, reasoning: false, images: false, cost: FREE },
      models: [],
    };

    // when
    const offered = await providerModels(declared.id, declared);

    // then
    expect(offered.models).toEqual(['openai/gpt-test']);
  });
});
