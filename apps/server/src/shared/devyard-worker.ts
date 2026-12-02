import { resolve } from 'node:path';
import type { AgentTools } from '../domain/agent-tools.ts';
import type { DeclaredProvider } from '../domain/providers.ts';

export const DEVYARD_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');

const AGENT_WORKER = resolve(import.meta.dirname, '..', 'cli', 'agent-worker.ts');
const NODE_FLAGS = ['--experimental-transform-types', '--disable-warning=ExperimentalWarning'];

export function devyardWorkerArgs(args: string[]): string[] {
  return [...NODE_FLAGS, AGENT_WORKER, ...args];
}

export function declaredProviderArgs(declared: DeclaredProvider | null): string[] {
  return declared === null ? [] : ['--declared-provider', JSON.stringify(declared)];
}

export function agentToolsArgs(tools: AgentTools): string[] {
  return tools.mcpServers.length === 0 && tools.skills.length === 0 ? [] : ['--agent-tools', JSON.stringify(tools)];
}

export function workerVariablesArgs(names: string[]): string[] {
  return names.length === 0 ? [] : ['--worker-variables', names.join(',')];
}
