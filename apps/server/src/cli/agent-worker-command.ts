import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { providerModels, runPiWorker } from '../agents/index.ts';
import type { PiWorkerRequest, SessionControl } from '../agents/index.ts';
import { NO_AGENT_TOOLS } from '../domain/agent-tools.ts';
import type { AgentTools } from '../domain/agent-tools.ts';
import type { DeclaredProvider } from '../domain/providers.ts';
import { EFFORTS } from '../domain/tenancy.ts';
import { agentToolsSchema } from '../shared/agent-tools.ts';
import { declaredProviderSchema } from '../shared/declared-provider.ts';

const WORKER_USAGE = `apps/server/src/cli/agent-worker.ts --provider <provider> --model <model> [--prompt <text> | --prompt-file <path>] [--effort <level>] [--fallback-model <model>] [--declared-provider <json>] [--agent-tools <json>] [--worker-variables <NAME,...>] [--session <id>] [--sessions <dir>] [--cwd <dir>] [--control <file> [--after <id>] [--idle-minutes <n>]]
apps/server/src/cli/agent-worker.ts models --provider <provider> [--declared-provider <json>]
--session <id> resumes an existing session; a new session gets its id from the first "session" line of the log.`;

const MODELS_COMMAND = 'models';
const RUN_OPTIONS = [
  '--provider',
  '--model',
  '--prompt',
  '--prompt-file',
  '--effort',
  '--fallback-model',
  '--declared-provider',
  '--agent-tools',
  '--worker-variables',
  '--session',
  '--sessions',
  '--cwd',
  '--control',
  '--after',
  '--idle-minutes',
];
const MODELS_OPTIONS = ['--provider', '--declared-provider'];
const DEFAULT_SESSIONS_DIR = join(process.env['XDG_CACHE_HOME'] || join(homedir(), '.cache'), 'devyard', 'pi-sessions');
const DEFAULT_IDLE_MINUTES = 60;
const MINUTE_MS = 60_000;
const effortSchema = z.union([z.enum(EFFORTS), z.literal('')]);
const idleMinutesSchema = z.coerce.number().int().nonnegative();

export async function agentWorkerCommand(args: string[]): Promise<number> {
  if (args[0] === MODELS_COMMAND) {
    const values = optionsOf(args.slice(1), MODELS_OPTIONS);
    await print(`${JSON.stringify(await providerModels(values.get('--provider') ?? '', declaredProviderOf(values)))}\n`);
    return 0;
  }
  const exitCode = await runPiWorker(workerRequest(optionsOf(args, RUN_OPTIONS)), (text) => process.stdout.write(text));
  await print('');
  return exitCode;
}

function print(text: string): Promise<void> {
  return new Promise((done) => process.stdout.write(text, () => done()));
}

function optionsOf(args: string[], known: string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let at = 0; at < args.length; at += 2) {
    const [option = '', value] = args.slice(at, at + 2);
    if (!known.includes(option) || value === undefined) {
      throw new Error(`the agent worker does not take '${option}'. ${WORKER_USAGE}`);
    }
    values.set(option, value);
  }
  return values;
}

function workerRequest(values: Map<string, string>): PiWorkerRequest {
  const promptFile = values.get('--prompt-file');
  const prompt = (promptFile === undefined ? values.get('--prompt') : readFileSync(promptFile, 'utf8')) ?? '';
  const control = controlOf(values);
  if (control === null && prompt.trim() === '') {
    throw new Error(`the agent worker needs a prompt. ${WORKER_USAGE}`);
  }
  const provider = values.get('--provider') ?? '';
  const modelId = values.get('--model') ?? '';
  if (provider === '' || modelId === '') {
    throw new Error(`the agent worker needs --provider and --model. ${WORKER_USAGE}`);
  }
  const effort = effortSchema.safeParse(values.get('--effort') ?? '');
  if (!effort.success) {
    throw new Error(`the agent worker takes --effort ${EFFORTS.join(', ')}. ${WORKER_USAGE}`);
  }
  return {
    prompt,
    model: { provider, modelId },
    fallbackModel: values.get('--fallback-model') ?? '',
    declaredProvider: declaredProviderOf(values),
    tools: agentToolsOf(values),
    workerVariables: (values.get('--worker-variables') ?? '').split(',').filter((name) => name !== ''),
    effort: effort.data,
    session: values.get('--session') ?? '',
    sessionsDir: resolve(values.get('--sessions') ?? DEFAULT_SESSIONS_DIR),
    cwd: resolve(values.get('--cwd') ?? '.'),
    control,
  };
}

function controlOf(values: Map<string, string>): SessionControl | null {
  const file = values.get('--control');
  if (file === undefined) {
    return null;
  }
  const idleMinutes = idleMinutesSchema.safeParse(values.get('--idle-minutes') ?? DEFAULT_IDLE_MINUTES);
  if (!idleMinutes.success) {
    throw new Error(`the agent worker takes --idle-minutes as a whole number. ${WORKER_USAGE}`);
  }
  return { file: resolve(file), after: values.get('--after') ?? '', idleMs: idleMinutes.data * MINUTE_MS };
}

function declaredProviderOf(values: Map<string, string>): DeclaredProvider | null {
  const json = values.get('--declared-provider');
  if (json === undefined) {
    return null;
  }
  const declared = declaredProviderSchema.safeParse(JSON.parse(json));
  if (!declared.success) {
    throw new Error(`the agent worker cannot read --declared-provider: ${z.prettifyError(declared.error)}`);
  }
  return declared.data;
}

function agentToolsOf(values: Map<string, string>): AgentTools {
  const json = values.get('--agent-tools');
  if (json === undefined) {
    return NO_AGENT_TOOLS;
  }
  const tools = agentToolsSchema.safeParse(JSON.parse(json));
  if (!tools.success) {
    throw new Error(`the agent worker cannot read --agent-tools: ${z.prettifyError(tools.error)}`);
  }
  return tools.data;
}
