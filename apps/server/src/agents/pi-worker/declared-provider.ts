import { createProvider } from '@earendil-works/pi-ai';
import type { Api, FetchFunction, Model, ModelAuth, Provider, ProviderStreams, StreamOptions, ThinkingLevelMap } from '@earendil-works/pi-ai';
import { anthropicMessagesApi } from '@earendil-works/pi-ai/api/anthropic-messages.lazy';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { openAIResponsesApi } from '@earendil-works/pi-ai/api/openai-responses.lazy';
import { z } from 'zod';
import type { DeclaredModel, DeclaredProvider, ProviderApi } from '../../domain/providers.ts';
import { EFFORTS } from '../../domain/tenancy.ts';
import type { Effort } from '../../domain/tenancy.ts';
import { tokenSource } from './provider-token.ts';
import type { TokenSource } from './provider-token.ts';

const UNAUTHORIZED = 401;

const STREAMS: Record<ProviderApi, () => ProviderStreams> = {
  'openai-responses': openAIResponsesApi,
  'openai-completions': openAICompletionsApi,
  'anthropic-messages': anthropicMessagesApi,
};

const MODELS_PATH: Record<ProviderApi, string> = {
  'openai-responses': '/models',
  'openai-completions': '/models',
  'anthropic-messages': '/v1/models',
};

const LEVELS_NAMED_IN_THE_REQUEST: Effort[] = ['xhigh', 'max'];

const listedModelsSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

export function declaredProvider(declared: DeclaredProvider): Provider {
  const tokens = tokenSource(declared.token, `the provider ${declared.id}`);
  return createProvider({
    id: declared.id,
    name: declared.name,
    baseUrl: declared.baseUrl,
    auth: {
      apiKey: {
        name: `${declared.name} token`,
        resolve: async ({ signal }) => {
          if (declared.token.kind === 'none') {
            return { auth: {}, source: 'no token' };
          }
          const token = await tokens.current(signal);
          return token === undefined
            ? undefined
            : { auth: authOf(declared.api, token), source: declared.token.kind === 'env' ? declared.token.env : 'token command' };
        },
      },
    },
    models: declared.models.map((model) => modelOf(declared, model)),
    ...(declared.discover ? { fetchModels: ({ signal }: { signal: AbortSignal }) => discoveredModels(declared, tokens, signal) } : {}),
    api: withRenewedToken(STREAMS[declared.api](), tokens),
  });
}

function authOf(api: ProviderApi, token: string): ModelAuth {
  return api === 'anthropic-messages' ? { apiKey: token, headers: { authorization: `Bearer ${token}` } } : { apiKey: token };
}

function modelOf(declared: DeclaredProvider, model: DeclaredModel): Model<Api> {
  return {
    id: model.id,
    name: model.id,
    api: declared.api,
    provider: declared.id,
    baseUrl: declared.baseUrl,
    reasoning: model.reasoning,
    input: model.images ? ['text', 'image'] : ['text'],
    cost: model.cost,
    contextWindow: model.contextWindow,
    maxTokens: model.maxTokens,
    ...(model.efforts.length === 0 ? {} : { thinkingLevelMap: thinkingLevelMapOf(model.efforts) }),
  };
}

function thinkingLevelMapOf(efforts: Effort[]): ThinkingLevelMap {
  return Object.fromEntries(
    EFFORTS.flatMap((effort): [Effort, Effort | null][] => {
      if (!efforts.includes(effort)) {
        return [[effort, null]];
      }
      return LEVELS_NAMED_IN_THE_REQUEST.includes(effort) ? [[effort, effort]] : [];
    }),
  );
}

async function discoveredModels(declared: DeclaredProvider, tokens: TokenSource, signal: AbortSignal): Promise<Model<Api>[]> {
  const url = `${declared.baseUrl}${MODELS_PATH[declared.api]}`;
  const token = await tokens.current(signal);
  const response = await renewingFetch(tokens, globalThis.fetch)(url, {
    headers: token === undefined ? {} : { authorization: `Bearer ${token}`, 'x-api-key': token },
    signal,
  });
  if (!response.ok) {
    throw new Error(`the provider ${declared.id} answered ${response.status} to GET ${url}`);
  }
  const listed = listedModelsSchema.safeParse(await response.json());
  if (!listed.success) {
    throw new Error(`the provider ${declared.id} answered GET ${url} without a list of models in data`);
  }
  const excluded = declared.excludeModels.map((pattern) => new RegExp(pattern));
  return listed.data.data
    .filter((model) => model.id.startsWith(declared.modelPrefix))
    .filter((model) => !excluded.some((pattern) => pattern.test(model.id.slice(declared.modelPrefix.length))))
    .map((model) => modelOf(declared, { id: model.id, ...declared.discovered }));
}

function withRenewedToken(streams: ProviderStreams, tokens: TokenSource): ProviderStreams {
  const fetchOf = (options: StreamOptions | undefined): FetchFunction => renewingFetch(tokens, options?.fetch ?? globalThis.fetch);
  return {
    stream: (model, context, options) => streams.stream(model, context, { ...options, fetch: fetchOf(options) }),
    streamSimple: (model, context, options) => streams.streamSimple(model, context, { ...options, fetch: fetchOf(options) }),
  };
}

function renewingFetch(tokens: TokenSource, fetch: FetchFunction): FetchFunction {
  return async (input, init) => {
    const response = await fetch(input, init);
    if (response.status !== UNAUTHORIZED || !replayable(input, init)) {
      return response;
    }
    const token = await tokens.renewed(init?.signal ?? undefined);
    if (token === undefined) {
      return response;
    }
    await response.body?.cancel();
    return fetch(input, { ...init, headers: withToken(init?.headers, token) });
  };
}

function replayable(input: RequestInfo | URL, init: RequestInit | undefined): boolean {
  const body = init?.body;
  return !(input instanceof Request) && (body === undefined || body === null || typeof body === 'string');
}

function withToken(headers: HeadersInit | undefined, token: string): Headers {
  const renewed = new Headers(headers);
  renewed.set('authorization', `Bearer ${token}`);
  if (renewed.has('x-api-key')) {
    renewed.set('x-api-key', token);
  }
  return renewed;
}
