import type { Effort } from './tenancy.ts';

export const PROVIDER_APIS = ['openai-responses', 'openai-completions', 'anthropic-messages'] as const;

export type ProviderApi = (typeof PROVIDER_APIS)[number];

export const DEFAULT_TOKEN_REFRESH_MINUTES = 50;

export type ProviderToken = { kind: 'none' } | { kind: 'env'; env: string } | { kind: 'command'; command: string[]; refreshMinutes: number };

export interface CostPerMillionTokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface DeclaredModelTraits {
  contextWindow: number;
  maxTokens: number;
  reasoning: boolean;
  images: boolean;
  efforts: Effort[];
  cost: CostPerMillionTokens;
}

export interface DeclaredModel extends DeclaredModelTraits {
  id: string;
}

export interface DeclaredProvider {
  id: string;
  name: string;
  api: ProviderApi;
  baseUrl: string;
  token: ProviderToken;
  discover: boolean;
  modelPrefix: string;
  excludeModels: string[];
  discovered: DeclaredModelTraits;
  models: DeclaredModel[];
}

export type ProviderLoginState =
  | { state: 'none' }
  | { state: 'waiting'; url: string; code: string }
  | { state: 'done' }
  | { state: 'failed'; error: string };
