import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai';
import type { AssistantMessage, Message, Models } from '@earendil-works/pi-ai';
import { createRegistry, defineExtension, Harness, section } from '@earendil-works/pi-durable';
import type { Conversation, EntryId } from '@earendil-works/pi-durable';
import { openNodeJsonlStorage } from '@earendil-works/pi-durable/storage/jsonl/node';
import { createToolSearchExtension } from '@earendil-works/pi-durable/tool-search';
import { CodingTools } from '@earendil-works/pi-durable/tools';
import { z } from 'zod';
import type { AgentTools } from '../../domain/agent-tools.ts';
import { EFFORTS } from '../../domain/tenancy.ts';
import type { Effort } from '../../domain/tenancy.ts';
import { errorMessage } from '../../shared/errors.ts';
import { agentEnvironment, AgentExecutionEnv } from './agent-environment.ts';
import type { AgentEnvironment } from './agent-environment.ts';
import type { WorkerLine } from './log-lines.ts';
import type { DeclaredProvider } from '../../domain/providers.ts';
import { hasLogin, workerLoginStore } from './logins.ts';
import { connectMcpServers, mcpPrompt } from './mcp-servers.ts';
import type { McpConnections } from './mcp-servers.ts';
import { isListedModel, modelsWith } from './providers.ts';
import { hostSession, runOnePrompt } from './session-host.ts';
import type { SessionControl } from './session-host.ts';
import { discoveredSkills, skillsPrompt } from './skills.ts';

const context = BACKGROUND_CONTEXT;
const FAILED_EXIT = 1;
const STOPPED_EXIT = 143;
const STOP_SIGNALS: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];
const ENTRY_PAGE = 100;
const PROJECT_INSTRUCTIONS_FILE = 'AGENTS.md';
const PREAMBLE =
  'You are a coding agent. You work alone in the working directory below, and no person can answer you during this run. Use the tools to read files, change files and run commands.';

const RATE_LIMIT_DIAGNOSTIC = /rate-limit$/;
const rateLimitDetailsSchema = z.object({ status: z.string(), resetsAt: z.number().optional() });

export interface PiWorkerRequest {
  prompt: string;
  model: { provider: string; modelId: string };
  fallbackModel: string;
  declaredProvider: DeclaredProvider | null;
  tools: AgentTools;
  workerVariables: string[];
  effort: Effort | '';
  session: string;
  sessionsDir: string;
  cwd: string;
  control: SessionControl | null;
}

export interface ProviderModels {
  available: boolean;
  canLogIn: boolean;
  models: string[];
  efforts: Effort[];
}

type Write = (line: WorkerLine) => void;

export async function runPiWorker(request: PiWorkerRequest, print: (text: string) => void): Promise<number> {
  const write: Write = (line) => print(`${JSON.stringify(line)}\n`);
  try {
    const models = await modelsWith(request.model.provider, { declared: request.declaredProvider, credentials: workerLoginStore() });
    if (models.getModel(request.model.provider, request.model.modelId) === undefined) {
      const { errors } = await models.refresh({ providers: [request.model.provider] });
      errors.forEach((error, provider) => write({ type: 'error', message: `${provider}: ${errorMessage(error)}` }));
    }
    return await runSession(request, models, write);
  } catch (error) {
    write({ type: 'error', message: errorMessage(error) });
    if (request.control !== null) {
      write({ type: 'exit', code: FAILED_EXIT, end: 'error' });
    }
    return FAILED_EXIT;
  }
}

function offeredModel({ model, fallbackModel }: PiWorkerRequest, models: Models, write: Write): PiWorkerRequest['model'] {
  if (
    fallbackModel === '' ||
    models.getModel(model.provider, model.modelId) !== undefined ||
    models.getModel(model.provider, fallbackModel) === undefined
  ) {
    return model;
  }
  write({
    type: 'message',
    text: `Devyard: the provider ${model.provider} has no model ${model.modelId}, so this run uses ${fallbackModel}, the default of the profile`,
  });
  return { provider: model.provider, modelId: fallbackModel };
}

async function runSession(request: PiWorkerRequest, models: Models, write: Write): Promise<number> {
  const resumed = request.session !== '';
  const sessionId = resumed ? request.session : randomUUID();
  const sessionDir = join(request.sessionsDir, sessionId);
  if (resumed && !existsSync(sessionDir)) {
    throw new Error(`Devyard cannot resume the session ${sessionId}: the folder ${sessionDir} is missing`);
  }
  const model = offeredModel(request, models, write);
  if (models.getModel(model.provider, model.modelId) === undefined) {
    throw new Error(`the provider ${model.provider} has no model ${model.modelId}`);
  }
  mkdirSync(sessionDir, { recursive: true });
  write({ type: 'session', sessionId, resumed });
  const note = (text: string): void => write({ type: 'message', text });
  const skills = skillsPrompt(discoveredSkills(request.tools.skills, request.cwd, note));
  const environment = agentEnvironment(request.workerVariables);
  const mcp = await connectMcpServers(request.tools.mcpServers, { cwd: request.cwd, environment }, note);
  try {
    return await runHarness(request, { models, model, sessionDir, registry: codingRegistry(mcp, skills), mcp, environment }, write);
  } finally {
    await mcp.close();
  }
}

interface HarnessParts {
  models: Models;
  model: PiWorkerRequest['model'];
  sessionDir: string;
  registry: ReturnType<typeof createRegistry>;
  mcp: McpConnections;
  environment: AgentEnvironment;
}

async function runHarness(
  request: PiWorkerRequest,
  { models, model, sessionDir, registry, mcp, environment }: HarnessParts,
  write: Write,
): Promise<number> {
  const harness = await Harness.open(
    await openNodeJsonlStorage(sessionDir, context),
    {
      models,
      registry,
      env: ({ cwd = request.cwd }) => new AgentExecutionEnv(cwd, environment),
      onReport: (report) => write({ type: 'error', message: `${report.kind}: ${errorMessage(report.error)}` }),
    },
    context,
  );
  const endToolCommandsAndExit = (): void => {
    void harness
      .close(context)
      .then(() => mcp.close())
      .finally(() => process.exit(STOPPED_EXIT));
  };
  STOP_SIGNALS.forEach((signal) => process.once(signal, endToolCommandsAndExit));
  try {
    const root = await harness.root(context);
    await root.configure({ model, thinkingLevel: request.effort === '' ? null : request.effort, cwd: request.cwd }, context);
    const journal = entryJournal(root, write, (await root.entries({}, 1, undefined, context)).items[0]?.id);
    const watch = await root.watch(context);
    watch.start(async (call) => {
      if (call.kind === 'value') {
        await journal();
      }
    });
    const parts = { root, write, flush: journal };
    const exit =
      request.control === null
        ? { code: await runOnePrompt(parts, request.prompt), end: null }
        : await hostSession(parts, request.prompt, request.control);
    await watch.stop();
    await journal();
    if (exit.end !== null) {
      write({ type: 'exit', code: exit.code, end: exit.end });
    }
    return exit.code;
  } finally {
    STOP_SIGNALS.forEach((signal) => process.off(signal, endToolCommandsAndExit));
    await harness.close(context);
    await mcp.close();
    if (request.control !== null) {
      stopOwnGroup();
    }
  }
}

function stopOwnGroup(): void {
  process.on('SIGTERM', () => undefined);
  try {
    process.kill(-process.pid, 'SIGTERM');
  } catch {
    return;
  }
}

export async function providerModels(providerId: string, declared: DeclaredProvider | null): Promise<ProviderModels> {
  const models = await modelsWith(providerId, { declared, credentials: workerLoginStore() });
  const available = (await models.checkAuth(providerId)) !== undefined;
  if (available) {
    await models.refresh({ providers: [providerId] });
  }
  const catalog = available ? await models.getAvailable(providerId) : models.getModels(providerId);
  const offered = catalog.filter((model) => isListedModel(providerId, model.id));
  const efforts = new Set(offered.flatMap((model) => getSupportedThinkingLevels(model)));
  return {
    available,
    canLogIn: hasLogin(models, providerId),
    models: offered.map((model) => model.id),
    efforts: EFFORTS.filter((effort) => efforts.has(effort)),
  };
}

function codingRegistry(mcp: McpConnections, skills: string | undefined): ReturnType<typeof createRegistry> {
  const registry = createRegistry();
  registry.install(CodingTools);
  if (mcp.tools.length > 0) {
    registry.install(createToolSearchExtension());
    registry.install(defineExtension({ name: 'mcp', tools: mcp.tools }));
  }
  registry.install(
    defineExtension({
      name: 'devyard',
      sections: [
        section('preamble', () => PREAMBLE, { tag: false }),
        section('cwd', (input) => input.env?.cwd),
        section('project-instructions', (input) => projectInstructions(input.env?.cwd)),
        section('skills', () => skills),
        section('mcp-servers', () => mcpPrompt(mcp.servers)),
      ],
    }),
  );
  return registry;
}

function projectInstructions(cwd: string | undefined): string | undefined {
  const file = join(cwd ?? '.', PROJECT_INSTRUCTIONS_FILE);
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

function entryJournal(root: Conversation, write: Write, newestBeforeTheRun: EntryId | undefined): () => Promise<void> {
  let written = newestBeforeTheRun;
  let pending = Promise.resolve();
  const writeNewEntries = async (): Promise<void> => {
    const query = written === undefined ? { order: 'ascending' as const } : { minEntryId: written, order: 'ascending' as const };
    let page = await root.entries(query, ENTRY_PAGE, undefined, context);
    for (;;) {
      for (const entry of page.items) {
        if (written === undefined || entry.id > written) {
          written = entry.id;
          (entry.model ?? []).flatMap(linesOf).forEach(write);
        }
      }
      if (page.next === undefined) {
        return;
      }
      page = await root.entries(query, ENTRY_PAGE, page.next, context);
    }
  };
  return () => {
    pending = pending.then(writeNewEntries);
    return pending;
  };
}

function linesOf(message: Message): WorkerLine[] {
  if (message.role === 'toolResult') {
    const text = message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
    return message.isError ? [{ type: 'tool-error', name: message.toolName, text }] : [];
  }
  if (message.role !== 'assistant') {
    return [];
  }
  const { usage } = message;
  return [
    ...message.content.flatMap((part): WorkerLine[] => {
      if (part.type === 'text') {
        return [{ type: 'message', text: part.text }];
      }
      return part.type === 'toolCall' ? [{ type: 'tool', name: part.name, input: part.arguments }] : [];
    }),
    ...rateLimitLines(message),
    ...(message.errorMessage === undefined ? [] : [{ type: 'error' as const, message: message.errorMessage }]),
    {
      type: 'usage',
      model: message.model,
      inputTokens: usage.input,
      outputTokens: usage.output,
      cacheReadTokens: usage.cacheRead,
      cacheWriteTokens: usage.cacheWrite,
      costUsd: usage.cost.total,
    },
  ];
}

function rateLimitLines({ diagnostics = [] }: AssistantMessage): WorkerLine[] {
  return diagnostics.flatMap((diagnostic): WorkerLine[] => {
    const details = rateLimitDetailsSchema.safeParse(diagnostic.details);
    return RATE_LIMIT_DIAGNOSTIC.test(diagnostic.type) && details.success
      ? [{ type: 'rate-limit', status: details.data.status, resetsAt: details.data.resetsAt ?? null }]
      : [];
  });
}
