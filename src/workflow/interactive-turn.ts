import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FailureClass, Step } from '../domain/steps.ts';
import type { Message } from '../domain/work.ts';
import type { InteractivePhase } from '../domain/workflow.ts';
import type { ChosenAgent, PricedUsage } from '../ports/runtime.ts';
import type { TurnFiles } from '../sessions/index.ts';
import { promptHashOf, readPrompt } from '../shared/prompt.ts';
import { keepSessionRecord, previousAgentStep, sessionRecordOf, writeContract } from './contract-files.ts';
import { environmentText } from './item-environment.ts';
import { REPLY_FILE } from './interactive-prompts.ts';
import { blankStep, nextStepName } from './step-start.ts';
import { keepEvidence, usageRows } from './step-runner.ts';
import type { StepContext } from './step-runner.ts';

const ANSWERED_OUTCOME = 'answered';
const STOPPED_OUTCOME = 'stopped';
const ANSWER_FILE = 'answer.md';
const AGENT_LOG = 'agent.log';
const SUMMARY_CHARACTERS = 200;

export interface TurnStep {
  step: Step;
  files: TurnFiles;
}

export type TurnState = 'answered' | 'stopped' | 'timeout' | 'failed';

export interface EndedTurn {
  state: TurnState;
  reason: string;
  failure: FailureClass | null;
  usage: PricedUsage[];
  durationMs: number;
  sessionId: string;
  fresh: boolean;
}

export async function startTurnStep(context: StepContext, phase: InteractivePhase, chosen: ChosenAgent, message: Message | null): Promise<TurnStep> {
  const { store, worktreeDir, itemDir } = context;
  const messages = await store.work.messages(context.item.id);
  const steps = await store.steps.steps(context.item.id);
  const item = await store.work.changeItem(context.item.id, { worktreeDir, lastSeenMessageId: message?.id ?? context.item.lastSeenMessageId }, null);
  writeContract(worktreeDir, {
    item,
    sourceUrl: context.sourceUrl,
    sourceComments: context.sourceComments,
    messages,
    gateLog: '',
    previousStep: previousAgentStep(steps),
    attachments: (await store.attachments.attachmentsOfItem(item.id)).filter((attachment) => attachment.messageId !== null),
    environment: environmentText(itemDir),
    sessionRecord: sessionRecordOf(itemDir),
  });
  const name = await nextStepName(store, item.id, phase.id);
  const stepDir = join(itemDir, 'steps', name);
  mkdirSync(stepDir, { recursive: true });
  const step = await store.steps.startStep({
    ...blankStep(item, name, phase.id, 'agent', steps.filter((earlier) => earlier.phase === phase.id).length + 1, stepDir, context.now()),
    agent: chosen.profile.name,
    model: chosen.model,
    effort: chosen.effort,
  });
  return { step, files: turnFilesOf(stepDir) };
}

export function turnFilesOf(stepDir: string): TurnFiles {
  return { log: join(stepDir, AGENT_LOG), answer: join(stepDir, ANSWER_FILE) };
}

export function liveAnswerOf(files: TurnFiles): string {
  return existsSync(files.answer) ? readFileSync(files.answer, 'utf8') : '';
}

export async function finishTurnStep(context: StepContext, phase: InteractivePhase, step: Step, ended: EndedTurn, runtime: string): Promise<Step> {
  const { store, worktreeDir, itemDir, team } = context;
  const files = turnFilesOf(step.dir);
  const replyFile = join(worktreeDir, '.devyard', REPLY_FILE);
  const reply = existsSync(replyFile) ? readFileSync(replyFile, 'utf8').trim() : '';
  const answer = reply !== '' ? reply : liveAnswerOf(files).trim();
  keepSessionRecord(worktreeDir, itemDir);
  keepEvidence(join(worktreeDir, '.devyard', 'evidence'), join(step.dir, 'evidence'));
  if (answer !== '') {
    writeFileSync(join(step.dir, 'message.md'), `${answer}\n`);
  }
  const template = ended.fresh ? readPrompt(team.settings.promptRoot, phase.prompt) : '';
  const finished = await store.steps.finishStep(step.id, {
    state: stateOf(ended.state),
    outcome: ended.state === 'answered' ? ANSWERED_OUTCOME : ended.state === 'stopped' ? STOPPED_OUTCOME : 'failed',
    failure: ended.failure,
    summary: [answer === '' ? ended.reason : (answer.split('\n')[0]?.slice(0, SUMMARY_CHARACTERS) ?? '')],
    message: answer,
    sessionId: ended.sessionId,
    promptFile: ended.fresh ? phase.prompt : '',
    promptHash: ended.fresh ? promptHashOf(template) : '',
    endedAt: context.now().toISOString(),
  });
  const run = { exitCode: 0, usage: ended.usage, turns: 1, durationMs: ended.durationMs, failure: ended.failure, error: '' };
  await store.steps.recordUsage(usageRows(finished, runtime, step.model, run));
  await store.work.postMessage({ itemId: step.itemId, author: 'devyard', userId: null, body: threadAnswer(answer, ended) });
  return finished;
}

function stateOf(state: TurnState): Step['state'] {
  if (state === 'answered') {
    return 'finished';
  }
  return state === 'stopped' ? 'cancelled' : 'failed';
}

function threadAnswer(answer: string, { state, reason }: EndedTurn): string {
  if (state === 'answered') {
    return answer === '' ? 'The agent ended its turn without an answer.' : answer;
  }
  const note =
    state === 'stopped'
      ? 'A person stopped the turn.'
      : state === 'timeout'
        ? 'Devyard stopped the turn at its timeout.'
        : `The turn failed: ${reason}`;
  return answer === '' ? note : `${answer}\n\n${note}`;
}
