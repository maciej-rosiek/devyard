import { z } from 'zod';
import { AgentDetached } from '../domain/steps.ts';
import type { Step } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { ActionRequest, Item, Message } from '../domain/work.ts';
import type { InteractivePhase, Workflow } from '../domain/workflow.ts';
import type { AgentSession } from '../ports/session.ts';
import type { Store } from '../ports/store.ts';
import { TurnSessions } from '../sessions/index.ts';
import type { TurnOutcome } from '../sessions/index.ts';
import { errorMessage } from '../shared/errors.ts';
import { readPrompt, renderPrompt } from '../shared/prompt.ts';
import { conversationDirOf, endConversation, readConversation, writeConversation } from './conversation-file.ts';
import type { Conversation } from './conversation-file.ts';
import { decidePersonAction, phaseOf } from './engine.ts';
import { turnPrompts } from './interactive-prompts.ts';
import { endedOfSession, runBatchTurn, runSessionTurn } from './interactive-runs.ts';
import type { SessionTurnStep, TurnRun } from './interactive-runs.ts';
import { finishTurnStep, liveAnswerOf, startTurnStep, turnFilesOf } from './interactive-turn.ts';
import type { EndedTurn } from './interactive-turn.ts';
import { watchTurnOutput } from './interactive-output.ts';
import type { ItemAdvance } from './item-advance.ts';
import { PERSON_STOP } from './steers.ts';

const HOST_SANDBOX_KIND = 'host';
const sessionTurnSchema = z.object({ stepId: z.string() });

export interface InteractiveDependencies {
  store: Store;
  teamOf(teamId: string): Promise<Team>;
  workflowOf(team: Team, name: string): Workflow;
  advance: Pick<ItemAdvance, 'itemDirOf' | 'contextOf'>;
  sessionOf(runtime: string): AgentSession | null;
  attachToMessage(team: Team, item: Item, messageId: string, attachmentIds: string[]): Promise<void>;
  detach(): AbortSignal;
  report(where: string, error: unknown): void;
}

export interface LiveConversation {
  phase: string;
  since: string;
  queued: number;
  running: Step | null;
  answer: string;
}

interface Place {
  item: Item;
  team: Team;
  phase: InteractivePhase;
  itemDir: string;
}

export class InteractivePhases {
  private readonly deps: InteractiveDependencies;
  private readonly sessions: TurnSessions<SessionTurnStep>;
  private readonly chains = new Map<string, Promise<void>>();
  private readonly busy = new Map<string, number>();
  private readonly generations = new Map<string, number>();
  private readonly entered = new Set<string>();
  private readonly outcomes = new Map<string, (outcome: TurnOutcome) => void>();
  private readonly batchRuns = new Map<string, AbortController>();

  constructor(deps: InteractiveDependencies) {
    this.deps = deps;
    this.sessions = new TurnSessions({
      sessionOf: deps.sessionOf,
      turnSchema: sessionTurnSchema,
      onTurnEnd: (_dir, { stepId }, outcome) => this.outcomes.get(stepId)?.(outcome),
      detached: deps.detach,
    });
  }

  isRunning(itemId: string): boolean {
    return (this.busy.get(itemId) ?? 0) > 0;
  }

  async enter(team: Team, item: Item, phase: InteractivePhase): Promise<void> {
    const key = `${item.id}:${phase.id}`;
    if (this.entered.has(key)) {
      return;
    }
    this.entered.add(key);
    const itemDir = await this.deps.advance.itemDirOf(team, item);
    const conversation = readConversation(itemDir);
    if (conversation?.phase === phase.id) {
      return;
    }
    if (conversation) {
      endConversation(itemDir, conversation.phase);
    }
    writeConversation(itemDir, { phase: phase.id, since: new Date().toISOString(), queued: [] });
    this.enqueue(item.id, null);
  }

  async talk(itemId: string, text: string, userId: string, attachmentIds: string[]): Promise<Message> {
    const { item, team, itemDir } = await this.placeOf(itemId);
    if (text.trim() === '' && attachmentIds.length === 0) {
      throw new Error('the message is empty');
    }
    const message = await this.deps.store.work.postMessage({ itemId: item.id, author: 'person', userId, body: text.trim() });
    if (attachmentIds.length > 0) {
      await this.deps.attachToMessage(team, item, message.id, attachmentIds);
    }
    const conversation = await this.conversationIn(itemDir, item.id);
    writeConversation(itemDir, { ...conversation, queued: [...conversation.queued, message.id] });
    this.enqueue(item.id, message.id);
    return message;
  }

  async stop(itemId: string): Promise<boolean> {
    const batch = this.batchRuns.get(itemId);
    if (batch) {
      batch.abort(PERSON_STOP);
      return true;
    }
    const { itemDir } = await this.placeOf(itemId);
    return this.sessions.stop(conversationDirOf(itemDir));
  }

  async leaveFor(itemId: string, actionId: string, request: ActionRequest): Promise<void> {
    const item = await this.deps.store.work.item(itemId);
    if (!item || item.archived) {
      return;
    }
    const team = await this.deps.teamOf(item.teamId);
    const phase = phaseOf(this.deps.workflowOf(team, item.workflow), item.phase);
    if (phase.kind !== 'interactive') {
      return;
    }
    const { action } = decidePersonAction(phase, actionId, item.counters);
    if (action.requiresText && (request.text ?? '').trim() === '') {
      throw new Error(`"${action.label}" needs a text`);
    }
    await this.close(team, item, phase.id);
  }

  async close(team: Team, item: Item, phaseId: string): Promise<void> {
    this.generations.set(item.id, (this.generations.get(item.id) ?? 0) + 1);
    const itemDir = await this.deps.advance.itemDirOf(team, item);
    this.batchRuns.get(item.id)?.abort(PERSON_STOP);
    await this.sessions.close(conversationDirOf(itemDir));
    await this.chains.get(item.id);
    endConversation(itemDir, phaseId);
    this.entered.delete(`${item.id}:${phaseId}`);
  }

  async live(item: Item): Promise<LiveConversation | null> {
    const team = await this.deps.teamOf(item.teamId);
    const conversation = readConversation(await this.deps.advance.itemDirOf(team, item));
    if (conversation === null || conversation.phase !== item.phase) {
      return null;
    }
    const running = (await this.deps.store.steps.steps(item.id)).findLast((step) => step.state === 'running' && step.phase === item.phase) ?? null;
    return {
      phase: conversation.phase,
      since: conversation.since,
      queued: conversation.queued.length,
      running,
      answer: running ? liveAnswerOf(turnFilesOf(running.dir)) : '',
    };
  }

  async pickUp(): Promise<void> {
    const { store } = this.deps;
    for (const team of await store.tenancy.allTeams()) {
      for (const item of await store.work.items(team.id, { archived: false })) {
        const phase = phaseOf(this.deps.workflowOf(team, item.workflow), item.phase);
        if (phase.kind === 'interactive') {
          await this.pickUpItem(team, item, phase).catch((error: unknown) => this.deps.report(item.key, error));
        }
      }
    }
  }

  async ownsStep(step: Step): Promise<boolean> {
    const item = await this.deps.store.work.item(step.itemId);
    if (!item || item.archived || item.phase !== step.phase) {
      return false;
    }
    const team = await this.deps.teamOf(item.teamId);
    return phaseOf(this.deps.workflowOf(team, item.workflow), item.phase).kind === 'interactive';
  }

  private async pickUpItem(team: Team, item: Item, phase: InteractivePhase): Promise<void> {
    const itemDir = await this.deps.advance.itemDirOf(team, item);
    const conversation = readConversation(itemDir);
    if (conversation?.phase !== phase.id) {
      return;
    }
    this.entered.add(`${item.id}:${phase.id}`);
    const running = (await this.deps.store.steps.steps(item.id)).filter((step) => step.state === 'running' && step.phase === phase.id);
    const hosted = new Set(this.sessions.stored(conversationDirOf(itemDir))?.pending.map(({ turn }) => turn.stepId) ?? []);
    for (const step of running) {
      const outcome = hosted.has(step.id) ? this.outcomeOf(step.id) : null;
      this.chain(item.id, () => this.adoptTurn(team, item, phase, step, outcome));
    }
    if (hosted.size > 0) {
      await this.sessions.pickUp(conversationDirOf(itemDir));
    }
    conversation.queued.forEach((messageId) => this.enqueue(item.id, messageId));
  }

  private async adoptTurn(team: Team, item: Item, phase: InteractivePhase, step: Step, outcome: Promise<TurnOutcome> | null): Promise<void> {
    const context = await this.deps.advance.contextOf(team, item);
    const chosen = context.agentFor({ fast: false });
    const turn: TurnRun = { context, chosen, phase, step, prompts: { opening: '', followUp: '' } };
    const ended = outcome
      ? endedOfSession(await outcome, false, step)
      : await this.batch(item.id, turn, '', { process: step.process, startedAt: step.startedAt });
    await finishTurnStep(context, phase, step, ended, chosen.profile.provider);
  }

  private enqueue(itemId: string, messageId: string | null): void {
    const generation = this.generations.get(itemId) ?? 0;
    this.chain(itemId, async () => {
      if ((this.generations.get(itemId) ?? 0) === generation) {
        await this.runTurn(itemId, messageId).catch(async (error: unknown) => {
          if (!(error instanceof AgentDetached)) {
            await this.deps.store.work.postMessage({
              itemId,
              author: 'devyard',
              userId: null,
              body: `The turn could not run: ${errorMessage(error)}`,
            });
          }
          throw error;
        });
      }
    });
  }

  private chain(itemId: string, work: () => Promise<void>): void {
    this.busy.set(itemId, (this.busy.get(itemId) ?? 0) + 1);
    const next = (this.chains.get(itemId) ?? Promise.resolve())
      .then(work)
      .catch((error: unknown) => {
        if (!(error instanceof AgentDetached)) {
          this.deps.report(itemId, error);
        }
      })
      .finally(() => this.busy.set(itemId, (this.busy.get(itemId) ?? 1) - 1));
    this.chains.set(itemId, next);
  }

  private async runTurn(itemId: string, messageId: string | null): Promise<void> {
    const { store } = this.deps;
    const { item, team, phase, itemDir } = await this.placeOf(itemId);
    const conversation = await this.conversationIn(itemDir, item.id);
    writeConversation(itemDir, { ...conversation, queued: conversation.queued.filter((queued) => queued !== messageId) });
    const message = messageId === null ? null : ((await store.work.messages(item.id)).find((candidate) => candidate.id === messageId) ?? null);
    const context = await this.deps.advance.contextOf(team, item);
    const chosen = context.agentFor({ fast: false });
    const { profile, runtime } = chosen;
    const hosted = this.deps.sessionOf(runtime.kind) !== null && team.settings.sandbox.kind === HOST_SANDBOX_KIND;
    const { step } = await startTurnStep(context, phase, chosen, message);
    const earlier = (await store.steps.steps(item.id)).filter(
      (other) => other.phase === phase.id && other.id !== step.id && other.startedAt >= conversation.since,
    );
    const attachments =
      message === null ? 0 : (await store.attachments.attachmentsOfItem(item.id)).filter((file) => file.messageId === message.id).length;
    const brief = renderPrompt(readPrompt(team.settings.promptRoot, phase.prompt), {
      itemId: item.key,
      groupKey: item.groupKey,
      round: String(step.round),
      homeDir: team.settings.homeDir,
    });
    const prompts = turnPrompts(brief, message === null ? null : { text: message.body, attachments }, earlier.length > 0, !hosted);
    const turn: TurnRun = { context, chosen, phase, step, prompts };
    const stopWatching = watchTurnOutput(store, step);
    let ended: EndedTurn;
    try {
      if (hosted) {
        const conversationDir = conversationDirOf(itemDir);
        ended = await runSessionTurn(turn, {
          sessions: this.sessions,
          conversationDir,
          awaitOutcome: (stepId) => this.outcomeOf(stepId),
          stop: () => void this.sessions.stop(conversationDir),
        });
      } else {
        ended = await this.batch(item.id, turn, earlier.findLast((other) => other.sessionId !== '')?.sessionId ?? '');
      }
    } finally {
      stopWatching();
    }
    await finishTurnStep(context, phase, step, ended, profile.provider);
  }

  private async batch(
    itemId: string,
    turn: TurnRun,
    resumeSession: string,
    adopt?: { process: Step['process']; startedAt: string },
  ): Promise<EndedTurn> {
    const controller = new AbortController();
    this.batchRuns.set(itemId, controller);
    try {
      return await runBatchTurn(turn, resumeSession, controller.signal, this.deps.detach(), adopt);
    } finally {
      this.batchRuns.delete(itemId);
    }
  }

  private outcomeOf(stepId: string): Promise<TurnOutcome> {
    return new Promise((resolve) =>
      this.outcomes.set(stepId, (outcome) => {
        this.outcomes.delete(stepId);
        resolve(outcome);
      }),
    );
  }

  private async conversationIn(itemDir: string, itemId: string): Promise<Conversation> {
    const conversation = readConversation(itemDir);
    if (conversation === null) {
      throw new Error(`the item ${itemId} has no conversation`);
    }
    return conversation;
  }

  private async placeOf(itemId: string): Promise<Place> {
    const item = await this.deps.store.work.item(itemId);
    if (!item) {
      throw new Error(`Devyard has no item ${itemId}`);
    }
    if (item.archived) {
      throw new Error(`${item.key} is archived. Restore it first`);
    }
    const team = await this.deps.teamOf(item.teamId);
    const phase = phaseOf(this.deps.workflowOf(team, item.workflow), item.phase);
    if (phase.kind !== 'interactive') {
      throw new Error(`${item.key} is in ${phase.id}, which is no interactive phase`);
    }
    return { item, team, phase, itemDir: await this.deps.advance.itemDirOf(team, item) };
  }
}
