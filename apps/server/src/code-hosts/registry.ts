import type { CodeHost } from '../ports/code-host.ts';
import { githubCodeHost } from './github.ts';

const CODE_HOSTS: CodeHost[] = [githubCodeHost];

export const CODE_HOST_KINDS = CODE_HOSTS.map((codeHost) => codeHost.kind);

export function codeHostFor(kind: string): CodeHost {
  const codeHost = CODE_HOSTS.find((candidate) => candidate.kind === kind);
  if (!codeHost) {
    throw new Error(`Devyard has no code host '${kind}'. It has: ${CODE_HOST_KINDS.join(', ')}`);
  }
  return codeHost;
}
