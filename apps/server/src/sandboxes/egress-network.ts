import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run, succeeds } from '../shared/command.ts';

const PROXY_PORT = '3128';
const PROXY_SCRIPT = fileURLToPath(new URL('./egress-proxy.ts', import.meta.url));
const MOUNTED_SCRIPT = '/devyard-egress.ts';

export interface EgressNetwork {
  args: string[];
  env: Record<string, string>;
}

const ensured = new Map<string, Promise<void>>();

function nameOf(hosts: string[]): string {
  return `devyard-egress-${createHash('sha256')
    .update([...hosts].sort().join('\n'))
    .digest('hex')
    .slice(0, 12)}`;
}

async function create(runtime: string, name: string, hosts: string[], proxyImage: string): Promise<void> {
  if (!(await succeeds(runtime, ['network', 'inspect', name]))) {
    await run(runtime, ['network', 'create', '--internal', name]);
  }
  if (!(await succeeds(runtime, ['container', 'inspect', name]))) {
    await run(runtime, [
      'run',
      '--detach',
      '--name',
      name,
      '--restart',
      'unless-stopped',
      '--label',
      'devyard.egress=1',
      '--volume',
      `${PROXY_SCRIPT}:${MOUNTED_SCRIPT}:ro`,
      proxyImage,
      'node',
      MOUNTED_SCRIPT,
      PROXY_PORT,
      ...hosts,
    ]);
    await run(runtime, ['network', 'connect', name, name]);
  }
}

export async function egressNetwork(runtime: string, hosts: string[], proxyImage: string): Promise<EgressNetwork> {
  if (hosts.length === 0) {
    return { args: ['--network', 'none'], env: {} };
  }
  const name = nameOf(hosts);
  const pending = ensured.get(name) ?? create(runtime, name, hosts, proxyImage);
  ensured.set(name, pending);
  await pending.catch((error: unknown) => {
    ensured.delete(name);
    throw error;
  });
  const proxy = `http://${name}:${PROXY_PORT}`;
  return {
    args: ['--network', name],
    env: {
      HTTPS_PROXY: proxy,
      HTTP_PROXY: proxy,
      https_proxy: proxy,
      http_proxy: proxy,
      NO_PROXY: 'localhost,127.0.0.1',
      no_proxy: 'localhost,127.0.0.1',
    },
  };
}
