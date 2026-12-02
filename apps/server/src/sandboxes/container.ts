import type { ContainerSettings, SandboxProfile } from '../domain/sandbox.ts';
import type { SandboxAdapter } from '../ports/sandbox.ts';
import { childEnvironment, claudeSettings } from '../shared/child-environment.ts';
import { succeeds } from '../shared/command.ts';
import { DEVYARD_ROOT } from '../shared/devyard-worker.ts';
import { egressNetwork } from './egress-network.ts';
import type { EgressNetwork } from './egress-network.ts';

const CACHE_DIR = '/cache';
const IMAGE_NODE = 'node';
let runs = 0;
const openedCacheVolumes = new Set<string>();

async function openCacheVolume({ runtime, image, cacheVolume }: ContainerSettings): Promise<void> {
  const key = `${runtime}/${cacheVolume}`;
  if (cacheVolume === '' || openedCacheVolumes.has(key)) {
    return;
  }
  openedCacheVolumes.add(key);
  await succeeds(runtime, ['run', '--rm', '--user', '0:0', '--volume', `${cacheVolume}:${CACHE_DIR}`, image, 'chmod', '1777', CACHE_DIR]);
}

async function networkOf(container: ContainerSettings, profile: SandboxProfile): Promise<EgressNetwork> {
  if (container.network === 'host') {
    return { args: ['--network', 'host'], env: {} };
  }
  if (container.network === 'none') {
    return { args: ['--network', 'none'], env: {} };
  }
  return egressNetwork(container.runtime, profile.allowedHosts, container.proxyImage);
}

function limitsOf({ cpus, memory, pids }: ContainerSettings): string[] {
  return [
    ...(cpus === null ? [] : ['--cpus', String(cpus)]),
    ...(memory === '' ? [] : ['--memory', memory]),
    ...(pids === null ? [] : ['--pids-limit', String(pids)]),
  ];
}

function userOf(): string[] {
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  return uid === undefined || gid === undefined ? [] : ['--user', `${uid}:${gid}`];
}

export const containerSandbox: SandboxAdapter = {
  kind: 'container',
  open({ settings, profile, worktreeDir, readOnlyDirs, credentials, name }) {
    const { container } = settings;
    return {
      kind: 'container',
      async prepare(command, workingDir, purpose) {
        const agent = purpose === 'agent';
        runs += 1;
        const containerName = `devyard-${name}-${runs}`.replace(/[^A-Za-z0-9_.-]/g, '-');
        const network = await networkOf(container, profile);
        await openCacheVolume(container);
        const mounts = [
          '--volume',
          `${worktreeDir}:${worktreeDir}`,
          ...[
            ...readOnlyDirs,
            ...(agent ? [DEVYARD_ROOT] : []),
            ...(credentials.filesDir === '' ? [] : [credentials.filesDir]),
            ...(profile.settingsFile === '' ? [] : [profile.settingsFile]),
          ].flatMap((dir) => ['--volume', `${dir}:${dir}:ro`]),
          ...(container.cacheVolume === '' ? [] : ['--volume', `${container.cacheVolume}:${CACHE_DIR}`]),
        ];
        const environment = [
          '--env',
          'HOME=/tmp',
          ...Object.entries(claudeSettings()).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
          ...(container.cacheVolume === '' ? [] : ['--env', `XDG_CACHE_HOME=${CACHE_DIR}`, '--env', `npm_config_cache=${CACHE_DIR}/npm`]),
          ...(agent ? ['--env', 'NODE_USE_ENV_PROXY=1'] : []),
          ...Object.entries(network.env).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
          ...Object.keys(credentials.env).flatMap((key) => ['--env', key]),
        ];
        return {
          program: container.runtime,
          args: [
            'run',
            '--rm',
            '--init',
            '--name',
            containerName,
            '--label',
            'devyard.run=1',
            ...userOf(),
            '--workdir',
            workingDir,
            ...mounts,
            ...environment,
            ...limitsOf(container),
            ...network.args,
            container.image,
            agent ? IMAGE_NODE : command.program,
            ...command.args,
          ],
          env: { ...childEnvironment(), ...credentials.env },
          finish: async () => {
            await succeeds(container.runtime, ['rm', '--force', containerName]);
          },
        };
      },
    };
  },
};
