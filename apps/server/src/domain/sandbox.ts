export const SANDBOX_KINDS = ['host', 'container'] as const;

export type SandboxKind = (typeof SANDBOX_KINDS)[number];

export const CONTAINER_RUNTIMES = ['docker', 'podman'] as const;

export type ContainerRuntime = (typeof CONTAINER_RUNTIMES)[number];

export const CONTAINER_NETWORKS = ['allow-list', 'none', 'host'] as const;

export type ContainerNetwork = (typeof CONTAINER_NETWORKS)[number];

export interface SandboxProfile {
  name: string;
  settingsFile: string;
  allowedHosts: string[];
  credentials: string[];
  credentialFiles: string[];
}

export interface ContainerSettings {
  runtime: ContainerRuntime;
  image: string;
  proxyImage: string;
  network: ContainerNetwork;
  cpus: number | null;
  memory: string;
  pids: number | null;
  cacheVolume: string;
}

export interface SandboxSettings {
  kind: SandboxKind;
  defaultProfile: string;
  profiles: SandboxProfile[];
  agentWrapper: string[];
  gateWrapper: string[];
  container: ContainerSettings;
}

export interface EnvironmentHooks {
  up: string[];
  down: string[];
}

export const NO_ENVIRONMENT: EnvironmentHooks = { up: [], down: [] };

export const DEFAULT_CONTAINER: ContainerSettings = {
  runtime: 'docker',
  image: '',
  proxyImage: 'node:22-alpine',
  network: 'allow-list',
  cpus: null,
  memory: '',
  pids: null,
  cacheVolume: 'devyard-cache',
};

export const HOST_SANDBOX: SandboxSettings = {
  kind: 'host',
  defaultProfile: '',
  profiles: [],
  agentWrapper: [],
  gateWrapper: [],
  container: DEFAULT_CONTAINER,
};

export const NO_SANDBOX_PROFILE: SandboxProfile = { name: '', settingsFile: '', allowedHosts: [], credentials: [], credentialFiles: [] };

export function sandboxProfileOf(settings: SandboxSettings, name: string): SandboxProfile {
  const wanted = name === '' ? settings.defaultProfile : name;
  if (wanted === '') {
    return NO_SANDBOX_PROFILE;
  }
  const profile = settings.profiles.find((candidate) => candidate.name === wanted);
  if (!profile) {
    throw new Error(`the team has no sandbox profile '${wanted}'. It has: ${settings.profiles.map((known) => known.name).join(', ') || 'none'}`);
  }
  return profile;
}

export function sandboxWarnings(settings: SandboxSettings): string[] {
  return settings.kind === 'host'
    ? [
        'Agents and gate commands run on this machine as you, without a container.',
        'The agent runs its tools (bash, write, edit) without asking for permission.',
      ]
    : [];
}
