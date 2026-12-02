import { describe, expect, it } from 'vite-plus/test';
import { NO_AGENT_TOOLS } from '../domain/agent-tools.ts';
import type { AgentProfile } from '../domain/tenancy.ts';
import { fallbackOf } from './choice.ts';

const profile: AgentProfile = {
  name: 'claude',
  provider: 'claude-code',
  default: { model: 'claude-sonnet-5-5', effort: 'medium' },
  fast: { model: '', effort: '' },
  models: ['claude-opus-5-5', 'claude-sonnet-5-5'],
  efforts: ['low', 'medium', 'high'],
  declaredProvider: null,
  tools: NO_AGENT_TOOLS,
  workerVariables: [],
};

describe('the agent choice of a developer', () => {
  it('falls back to the default of the profile for a stored model or effort that the profile does not offer', () => {
    // given
    const stored = { profile: 'claude', model: 'opus', effort: 'ultrathink' };

    // when
    const fallback = fallbackOf(profile, profile.models, stored);

    // then
    expect(fallback).toEqual({ model: 'claude-sonnet-5-5', effort: 'medium' });
  });
});
