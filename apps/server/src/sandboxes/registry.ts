import type { SandboxAdapter } from '../ports/sandbox.ts';
import { containerSandbox } from './container.ts';
import { hostSandbox } from './host.ts';

const SANDBOXES: SandboxAdapter[] = [hostSandbox, containerSandbox];

export function sandboxAdapterFor(kind: string): SandboxAdapter {
  const adapter = SANDBOXES.find((candidate) => candidate.kind === kind);
  if (!adapter) {
    throw new Error(`Devyard has no sandbox '${kind}'. It has: ${SANDBOXES.map((known) => known.kind).join(', ')}`);
  }
  return adapter;
}
