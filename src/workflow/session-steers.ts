import { existsSync, rmSync } from 'node:fs';
import type { Message } from '../domain/work.ts';
import type { LiveSession, StepTurns } from '../ports/runtime.ts';
import type { TurnEnd } from '../ports/session.ts';
import type { Store } from '../ports/store.ts';
import { resultFileOf } from './contract-files.ts';
import { RESUMED_STEER_PROMPT, writeSteers } from './steers.ts';

const MISSING_RESULT_PROMPT =
  'Your turn ended without `.devyard/result.json`. Finish your task, with the steers in `.devyard/steer.md` if that file exists, wait for the commands you started in the background, and write `.devyard/result.json` as your last action.';

interface SessionSteersDependencies {
  store: Store;
  stepId: string;
  itemId: string;
  worktreeDir: string;
}

export class SessionSteers {
  private readonly deps: SessionSteersDependencies;
  private readonly delivered: Message[];
  private session: LiveSession | null = null;
  private askedForResult = false;
  private serial: Promise<unknown> = Promise.resolve();

  readonly turns: StepTurns = {
    live: (session) => {
      this.session = session;
      void this.steerNow().catch(() => false);
    },
    afterTurns: (lastTurn) => this.inTurn(() => this.nextPrompt(lastTurn)),
  };

  constructor(deps: SessionSteersDependencies, delivered: Message[]) {
    this.deps = deps;
    this.delivered = [...delivered];
  }

  steerNow(): Promise<boolean> {
    return this.inTurn(async () => {
      const steers = (await this.queuedSteers()).filter((message) => message.steer?.mode === 'now');
      const { session } = this;
      if (session === null || session.closing()) {
        return false;
      }
      if (steers.length > 0) {
        this.hand(steers);
        session.steer(RESUMED_STEER_PROMPT);
        await this.record(steers);
      }
      return true;
    });
  }

  private async nextPrompt(lastTurn: TurnEnd): Promise<string | null> {
    const steers = await this.queuedSteers();
    if (steers.length > 0) {
      this.hand(steers);
      await this.record(steers);
      return RESUMED_STEER_PROMPT;
    }
    if (lastTurn !== 'ended' || this.askedForResult || existsSync(resultFileOf(this.deps.worktreeDir))) {
      return null;
    }
    this.askedForResult = true;
    return MISSING_RESULT_PROMPT;
  }

  private hand(steers: Message[]): void {
    writeSteers(this.deps.worktreeDir, [...this.delivered, ...steers]);
    rmSync(resultFileOf(this.deps.worktreeDir), { force: true });
  }

  private async record(steers: Message[]): Promise<void> {
    const { store, stepId } = this.deps;
    this.delivered.push(...steers);
    await store.work.setSteerState(
      steers.map((steer) => steer.id),
      'delivered',
    );
    await store.steps.recordSteers(
      stepId,
      this.delivered.map((steer) => steer.id),
    );
  }

  private async queuedSteers(): Promise<Message[]> {
    return (await this.deps.store.work.messages(this.deps.itemId)).filter((message) => message.steer?.state === 'queued');
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.serial.then(work);
    this.serial = next.catch(() => undefined);
    return next;
  }
}
