import type { SandboxAdapter } from '../ports/sandbox.ts';
import { childEnvironment } from '../shared/child-environment.ts';

export const hostSandbox: SandboxAdapter = {
  kind: 'host',
  open({ settings, profile, worktreeDir, credentials }) {
    return {
      kind: 'host',
      async prepare(command, _workingDir, purpose) {
        const wrapper = (purpose === 'agent' ? settings.agentWrapper : settings.gateWrapper).map((argument) =>
          argument.replaceAll('{sandboxSettings}', profile.settingsFile).replaceAll('{worktree}', worktreeDir),
        );
        const [program = command.program, ...args] = [...wrapper, command.program, ...command.args];
        return { program, args, env: { ...childEnvironment(), ...credentials.env }, finish: async () => undefined };
      },
    };
  },
};
