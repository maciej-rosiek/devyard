import type { Context } from '@earendil-works/chord/context';
import type { ShellExecOptions } from '@earendil-works/pi-durable/env';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';
import { LOGINS_DEVELOPER_VARIABLE, LOGINS_FILE_VARIABLE } from '../../credentials/index.ts';

export type AgentEnvironment = Record<string, string>;

const LOGIN_VARIABLES = [LOGINS_FILE_VARIABLE, LOGINS_DEVELOPER_VARIABLE];

export function agentEnvironment(workerVariables: readonly string[]): AgentEnvironment {
  const keptByTheWorker = new Set([...LOGIN_VARIABLES, ...workerVariables]);
  return Object.fromEntries(
    Object.entries(process.env).flatMap(([name, value]) => (value === undefined || keptByTheWorker.has(name) ? [] : [[name, value]])),
  );
}

export class AgentExecutionEnv extends NodeExecutionEnv {
  readonly #environment: AgentEnvironment;

  constructor(cwd: string, environment: AgentEnvironment) {
    super({ cwd });
    this.#environment = environment;
  }

  override exec(command: string | readonly string[], options: ShellExecOptions | undefined, context: Context) {
    const withAgentEnvironment: ShellExecOptions = { ...options, env: { ...this.#environment, ...options?.env }, inheritEnv: false };
    return super.exec(command, options?.inheritEnv === false ? options : withAgentEnvironment, context);
  }
}
