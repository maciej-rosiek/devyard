import type { Question } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { ActionRequest, Item, Message, SteerMode } from '../domain/work.ts';
import type { InteractivePhase, PersonPhase, Workflow } from '../domain/workflow.ts';
import type { Store } from '../ports/store.ts';
import { decidePersonAction, failedAgentPhase, phaseOf } from './engine.ts';
import { answerText, CHANGE_OF_DIRECTION } from './thread-messages.ts';

interface PersonInputDependencies {
  store: Store;
  teamOf(teamId: string): Promise<Team>;
  workflowOf(team: Team, name: string): Workflow;
  isWorking(itemId: string): boolean;
  wake(): void;
  attachToMessage(team: Team, item: Item, messageId: string, attachmentIds: string[]): Promise<void>;
}

export class PersonInput {
  private readonly deps: PersonInputDependencies;

  constructor(deps: PersonInputDependencies) {
    this.deps = deps;
  }

  async act(itemId: string, actionId: string, request: ActionRequest, userId: string): Promise<Item> {
    const { store } = this.deps;
    const { item, team, phase } = await this.waitingItem(itemId);
    const decision = decidePersonAction(phase, actionId, item.counters);
    const questions = (request.answers ?? []).length > 0 ? await this.lastQuestions(item.id) : [];
    const text = answerText(questions, request);
    if (decision.action.requiresText && text === '') {
      throw new Error(`"${decision.action.label}" needs a text`);
    }
    if (decision.runs !== null && item.pendingAction !== null) {
      throw new Error(`Devyard works on ${item.key} already`);
    }
    const attachmentIds = request.attachments ?? [];
    const posted =
      text === '' && attachmentIds.length === 0 ? null : await store.work.postMessage({ itemId: item.id, author: 'person', userId, body: text });
    if (posted !== null && attachmentIds.length > 0) {
      await this.deps.attachToMessage(team, item, posted.id, attachmentIds);
    }
    const lastSeenMessageId = posted?.id ?? item.lastSeenMessageId;
    let changed = item;
    if (decision.workflow !== null) {
      const next = this.deps.workflowOf(team, decision.workflow);
      changed = await store.work.changeItem(
        item.id,
        { workflow: next.name, counters: {}, lastSeenMessageId },
        { type: 'item.changed', itemId: item.id },
      );
      changed = await store.work.moveItem(item.id, next.start, '');
    } else if (decision.to !== null || decision.runs !== null) {
      changed = await store.work.changeItem(
        item.id,
        {
          counters: decision.counters,
          pendingAction: decision.runs ?? item.pendingAction,
          ...(decision.to === null ? {} : { lastSeenMessageId }),
        },
        decision.runs === null ? null : { type: 'item.changed', itemId: item.id },
      );
      changed = decision.to === null ? changed : await store.work.moveItem(item.id, decision.to, '', request.sourceUpdate);
    }
    this.deps.wake();
    return changed;
  }

  async runFailedStepAgain(itemId: string): Promise<Item> {
    const { item, workflow } = await this.waitingItem(itemId);
    const phase = failedAgentPhase(workflow, await this.deps.store.steps.steps(item.id));
    if (phase === null) {
      throw new Error(`the last step of ${item.key} did not fail`);
    }
    const moved = await this.deps.store.work.moveItem(item.id, phase.id, '');
    this.deps.wake();
    return moved;
  }

  async say(itemId: string, text: string, userId: string, attachmentIds: string[] = []): Promise<Message> {
    const item = await this.requireItem(itemId);
    if (text.trim() === '' && attachmentIds.length === 0) {
      throw new Error('the message is empty');
    }
    const message = await this.deps.store.work.postMessage({
      itemId: item.id,
      author: 'person',
      userId,
      body: text.trim(),
    });
    if (attachmentIds.length > 0) {
      await this.deps.attachToMessage(await this.deps.teamOf(item.teamId), item, message.id, attachmentIds);
    }
    this.deps.wake();
    return message;
  }

  async steer(itemId: string, text: string, userId: string, mode: SteerMode, attachmentIds: string[] = []): Promise<Message> {
    const item = await this.requireItem(itemId);
    if (item.archived) {
      throw new Error(`${item.key} is archived. Restore it first`);
    }
    if (text.trim() === '') {
      throw new Error('the steer is empty');
    }
    const message = await this.deps.store.work.postMessage({
      itemId: item.id,
      author: 'person',
      userId,
      body: text.trim(),
      steer: { mode, state: 'queued' },
    });
    if (attachmentIds.length > 0) {
      await this.deps.attachToMessage(await this.deps.teamOf(item.teamId), item, message.id, attachmentIds);
    }
    this.deps.wake();
    return message;
  }

  async cancelSteer(itemId: string, messageId: string): Promise<void> {
    const message = (await this.deps.store.work.messages(itemId)).find((candidate) => candidate.id === messageId);
    if (message?.steer?.state !== 'queued') {
      throw new Error('only a queued steer can be cancelled');
    }
    await this.deps.store.work.setSteerState([messageId], 'cancelled');
  }

  async redirect(itemId: string, text: string, userId: string, attachmentIds: string[] = []): Promise<Item> {
    const { store } = this.deps;
    const { item, workflow } = await this.waitingItem(itemId);
    if (text.trim() === '') {
      throw new Error('describe the new direction');
    }
    const target = workflow.phases.find((phase) => phase.kind === 'agent' && phase.takeItemChanges);
    if (!target || target.kind !== 'agent') {
      throw new Error(`the workflow ${workflow.name} has no phase that takes a new direction`);
    }
    const posted = await store.work.postMessage({
      itemId: item.id,
      author: 'person',
      userId,
      body: `${CHANGE_OF_DIRECTION}\n\n${text.trim()}`,
    });
    if (attachmentIds.length > 0) {
      await this.deps.attachToMessage(await this.deps.teamOf(item.teamId), item, posted.id, attachmentIds);
    }
    const counters = Object.fromEntries(Object.entries(item.counters).filter(([name]) => name !== target.counter));
    await store.work.changeItem(item.id, { counters, lastSeenMessageId: posted.id }, null);
    const moved = await store.work.moveItem(item.id, target.id, '');
    this.deps.wake();
    return moved;
  }

  private async waitingItem(itemId: string): Promise<{ item: Item; team: Team; workflow: Workflow; phase: PersonPhase | InteractivePhase }> {
    const item = await this.requireItem(itemId);
    if (item.archived) {
      throw new Error(`${item.key} is archived. Restore it first`);
    }
    if (this.deps.isWorking(item.id)) {
      throw new Error(`Devyard works on ${item.key} already`);
    }
    const team = await this.deps.teamOf(item.teamId);
    const workflow = this.deps.workflowOf(team, item.workflow);
    const phase = phaseOf(workflow, item.phase);
    if (phase.kind !== 'person' && phase.kind !== 'interactive') {
      throw new Error(`${item.key} is in ${phase.id} and waits for no person`);
    }
    return { item, team, workflow, phase };
  }

  private async requireItem(itemId: string): Promise<Item> {
    const item = await this.deps.store.work.item(itemId);
    if (!item) {
      throw new Error(`Devyard has no item ${itemId}`);
    }
    return item;
  }

  private async lastQuestions(itemId: string): Promise<Question[]> {
    const steps = await this.deps.store.steps.steps(itemId);
    return steps.findLast((step) => step.questions.length > 0)?.questions ?? [];
  }
}
