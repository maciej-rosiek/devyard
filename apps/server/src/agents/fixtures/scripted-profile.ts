import { NO_AGENT_TOOLS } from '../../domain/agent-tools.ts';
import type { AgentProfile } from '../../domain/tenancy.ts';

export function scriptedProfile(provider: string, name = 'fake'): AgentProfile {
  return {
    name,
    provider,
    default: { model: `${provider}-model`, effort: '' },
    fast: { model: '', effort: '' },
    models: [],
    efforts: [],
    declaredProvider: null,
    tools: NO_AGENT_TOOLS,
    workerVariables: [],
  };
}
