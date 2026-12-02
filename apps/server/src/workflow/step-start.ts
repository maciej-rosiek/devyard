import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Step } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { AdoptedAgent, ChosenAgent } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { renderPrompt, promptHashOf, readPrompt } from '../shared/prompt.ts';
import { previousAgentStep, sessionRecordOf, writeContract } from './contract-files.ts';
import { continuedPrompt, sessionToContinue } from './continued-session.ts';
import { environmentText } from './item-environment.ts';
import { steeredPrompt, writeSteers } from './steers.ts';
import type { SteerDelivery } from './steers.ts';
import type { AgentStepSpec, StepContext } from './step-runner.ts';

const CONTRACT_DIR = '.devyard';

export interface StartedAgentStep {
  item: Item;
  step: Step;
  stepDir: string;
  prompt: string;
  contractDir: string;
  before: string;
  resumeSession: string;
  continued: boolean;
  adopted: AdoptedAgent | undefined;
}

export async function startAgentStep(
  context: StepContext,
  spec: AgentStepSpec,
  delivery: SteerDelivery,
  chosen: ChosenAgent,
): Promise<StartedAgentStep> {
  const { store, team, worktreeDir, executor } = context;
  const messages = await store.work.messages(context.item.id);
  const steps = await store.steps.steps(context.item.id);
  const item = await store.work.changeItem(context.item.id, { worktreeDir, lastSeenMessageId: messages.at(-1)?.id ?? '' }, null);
  const contractDir = writeContract(worktreeDir, {
    item,
    sourceUrl: context.sourceUrl,
    sourceComments: context.sourceComments,
    messages,
    gateLog: spec.gateLog,
    previousStep: previousAgentStep(steps),
    attachments: (await store.attachments.attachmentsOfItem(item.id)).filter((attachment) => attachment.messageId !== null),
    environment: environmentText(context.itemDir),
    sessionRecord: sessionRecordOf(context.itemDir),
  });
  if (spec.evidenceIn !== null) {
    cpSync(spec.evidenceIn, join(contractDir, 'evidence'), { recursive: true });
  }
  writeSteers(worktreeDir, delivery.steers);
  const { profile, model, effort } = chosen;
  const template = readPrompt(team.settings.promptRoot, spec.prompt);
  const promptHash = promptHashOf(template);
  const continued =
    spec.continuesSession && delivery.resumeSession === ''
      ? sessionToContinue(steps, { phase: spec.phase, agent: profile.name, promptFile: spec.prompt, promptHash })
      : '';
  const resumeSession = delivery.resumeSession || continued;
  const name = await nextStepName(store, item.id, spec.phase);
  const stepDir = join(context.itemDir, 'steps', name);
  mkdirSync(stepDir, { recursive: true });
  const prompt =
    continued === '' ? steeredPrompt(promptText(team, template, item, spec.round), delivery.steers, resumeSession) : continuedPrompt(delivery.steers);
  writeFileSync(join(stepDir, 'prompt.md'), prompt);
  const step = await store.steps.startStep({
    ...blankStep(item, name, spec.phase, 'agent', spec.round, stepDir, context.now()),
    agent: profile.name,
    model,
    effort,
    promptFile: spec.prompt,
    promptHash,
    steeredBy: delivery.steers.map((steer) => steer.id),
  });
  await store.work.setSteerState(
    delivery.steers.map((steer) => steer.id),
    'delivered',
  );
  const before = delivery.fingerprintBefore ?? (spec.forbidsChanges ? await executor.fingerprint(worktreeDir, item.repositories) : '');
  return { item, step, stepDir, prompt, contractDir, before, resumeSession, continued: continued !== '', adopted: undefined };
}

export function adoptAgentStep(context: StepContext, step: Step): StartedAgentStep {
  return {
    item: context.item,
    step,
    stepDir: step.dir,
    prompt: readFileSync(join(step.dir, 'prompt.md'), 'utf8'),
    contractDir: join(context.worktreeDir, CONTRACT_DIR),
    before: '',
    resumeSession: '',
    continued: false,
    adopted: { process: step.process, startedAt: step.startedAt },
  };
}

function promptText(team: Team, template: string, { key, groupKey }: Pick<Item, 'key' | 'groupKey'>, round: number): string {
  return renderPrompt(template, { itemId: key, groupKey, round: String(round), homeDir: team.settings.homeDir });
}

export async function nextStepName(store: Store, itemId: string, phase: string): Promise<string> {
  const steps = await store.steps.steps(itemId);
  return `${String(steps.length + 1).padStart(2, '0')}-${phase}`;
}

export function blankStep(
  item: Item,
  name: string,
  phase: string,
  kind: Step['kind'],
  round: number,
  dir: string,
  startedAt: Date,
): Omit<Step, 'id'> {
  return {
    itemId: item.id,
    teamId: item.teamId,
    name,
    phase,
    kind,
    round,
    agent: '',
    model: '',
    effort: '',
    state: 'running',
    outcome: '',
    failure: null,
    summary: [],
    reviewPoints: [],
    gate: [],
    questions: [],
    message: '',
    promptFile: '',
    promptHash: '',
    dir,
    startedAt: startedAt.toISOString(),
    endedAt: null,
    lastOutputAt: null,
    process: null,
    sessionId: '',
    steeredBy: [],
  };
}
