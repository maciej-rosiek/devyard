import type { OpenedSandbox } from '../ports/sandbox.ts';
import { childEnvironment } from '../shared/child-environment.ts';

export const PLAIN_SANDBOX: OpenedSandbox = {
  sandbox: {
    kind: 'host',
    prepare: async (command) => ({ ...command, env: childEnvironment(), finish: async () => undefined }),
  },
  close: () => undefined,
};
