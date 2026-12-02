import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OpenedSandbox } from '../ports/sandbox.ts';
import type { SessionEvent, SessionHandle } from '../ports/session.ts';
import { errorMessage } from '../shared/errors.ts';
import { checkGroup, stopGroup } from '../shared/process-group.ts';
import { factsDigest, readSessionFile, writeSessionFile } from './session-file.ts';
import type { SessionFile, TurnFiles } from './session-file.ts';
import type { SessionRequest, TurnOutcome, TurnSessionsDependencies } from './turn-types.ts';
import { nextHostDir, openingFailure } from './hosts.ts';
import { appendAnswer, fileSize, mirrorTurnLog } from './turn-files.ts';

const OPENING_TURN = 'opening';
const HOST_LOG = 'agent.log';
const PROMPT_FILE = 'prompt.md';
const STOP_TIMES = { graceMs: 5_000, killWaitMs: 2_000 };

interface Waiting<Turn> {
  turn: Turn;
  answered: () => void;
  retry: SessionRequest<Turn> | null;
  logFrom: number;
  fresh: boolean;
  files: TurnFiles | null;
}

interface Live<Turn> {
  handle: SessionHandle;
  events: AsyncIterator<SessionEvent>;
  runtime: string;
  profile: string;
  model: string;
  effort: string;
  facts: string;
  waiting: Map<string, Waiting<Turn>>;
  accepted: Set<string>;
  sandbox: OpenedSandbox | null;
  detached: AbortSignal | undefined;
  closing: boolean;
  following: Promise<void>;
}

export class TurnSessions<Turn> {
  private readonly deps: TurnSessionsDependencies<Turn>;
  private readonly live = new Map<string, Live<Turn>>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly unanswered = new Map<string, number>();

  constructor(deps: TurnSessionsDependencies<Turn>) {
    this.deps = deps;
  }

  answering(dir: string): boolean {
    return (this.unanswered.get(dir) ?? 0) > 0;
  }

  stored(dir: string): SessionFile<Turn> | null {
    return readSessionFile(dir, this.deps.turnSchema);
  }

  ask(dir: string, request: SessionRequest<Turn>): Promise<void> {
    this.count(dir, 1);
    return new Promise((answered) => void this.enqueue(dir, () => this.deliver(dir, request, answered)));
  }

  stop(dir: string): Promise<boolean> {
    return this.enqueue(dir, async () => {
      const live = this.live.get(dir);
      if (!live || live.waiting.size === 0) {
        return false;
      }
      live.handle.send({ type: 'cancel' });
      return true;
    });
  }

  close(dir: string): Promise<void> {
    return this.enqueue(dir, async () => {
      const stored = this.stored(dir);
      const live = this.live.get(dir) ?? (stored ? await this.attached(dir, stored) : null);
      if (live) {
        await this.closed(live);
      }
    });
  }

  pickUp(dir: string): Promise<void> {
    return this.enqueue(dir, async () => {
      const stored = this.stored(dir);
      if (!stored || stored.pending.length === 0 || this.live.has(dir)) {
        return;
      }
      this.count(dir, stored.pending.length);
      if (await this.attached(dir, stored)) {
        return;
      }
      writeSessionFile(dir, { ...stored, pending: [] });
      for (const { turn, logFrom, fresh, files } of stored.pending) {
        this.finish(
          dir,
          { turn, answered: () => undefined, retry: null, logFrom, fresh, files },
          { end: 'lost', reason: 'the agent session ended while Devyard was down', usage: [], sessionId: stored.sessionId, fresh },
        );
      }
    });
  }

  private enqueue<T>(dir: string, work: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(dir) ?? Promise.resolve()).then(work);
    this.queues.set(
      dir,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }

  private async deliver(dir: string, request: SessionRequest<Turn>, answered: () => void): Promise<void> {
    const waiting: Waiting<Turn> = { turn: request.turn, answered, retry: request, logFrom: 0, fresh: false, files: request.files ?? null };
    try {
      await this.delivered(dir, request, waiting);
    } catch (error) {
      this.finish(dir, waiting, { end: 'failed', reason: errorMessage(error), usage: [], sessionId: '', fresh: waiting.fresh });
    }
  }

  private async delivered(dir: string, request: SessionRequest<Turn>, waiting: Waiting<Turn>): Promise<void> {
    const { profile, model, effort, runtime } = request.agent;
    const stored = this.stored(dir);
    const reusable = stored !== null && stored.profile === profile.name && stored.runtime === runtime.kind;
    const factsChanged = reusable && stored.facts !== factsDigest(request.facts);
    const live = this.live.get(dir) ?? (stored ? await this.attached(dir, stored) : null);
    if (live && reusable && live.model === model && live.effort === effort) {
      this.prompt(dir, live, waiting, request, request.followUpPrompt(factsChanged));
      return;
    }
    if (live) {
      await this.closed(live);
    }
    if (reusable && stored.sessionId !== '') {
      if (await this.opened(dir, request, waiting, { prompt: request.followUpPrompt(factsChanged), resumeSession: stored.sessionId })) {
        return;
      }
    }
    await this.opened(dir, request, waiting, { prompt: request.openingPrompt });
  }

  private prompt(dir: string, live: Live<Turn>, waiting: Waiting<Turn>, request: SessionRequest<Turn>, text: string): void {
    writeFileSync(join(request.promptDir, PROMPT_FILE), text);
    waiting.logFrom = fileSize(live.handle.logFile);
    const id = live.handle.send({ type: 'prompt', text });
    live.waiting.set(id, waiting);
    live.facts = factsDigest(request.facts);
    this.save(dir, live);
    request.onSent?.(live.handle.process);
  }

  private async opened(
    dir: string,
    request: SessionRequest<Turn>,
    waiting: Waiting<Turn>,
    start: { prompt: string; resumeSession?: string },
  ): Promise<boolean> {
    const { profile, model, effort, runtime } = request.agent;
    const { kind } = runtime;
    const session = this.deps.sessionOf(kind);
    if (!session) {
      throw new Error(`the agent runtime ${kind} has no session`);
    }
    const resuming = start.resumeSession !== undefined;
    waiting.fresh = !resuming;
    writeFileSync(join(request.promptDir, PROMPT_FILE), start.prompt);
    const logFile = join(nextHostDir(dir), HOST_LOG);
    const sandbox = request.openSandbox ? await request.openSandbox() : null;
    let handle: SessionHandle;
    try {
      handle = await session.open({ profile, model, effort, workingDir: request.workingDir, logFile, sandbox: sandbox?.sandbox, ...start });
    } catch (error) {
      sandbox?.close();
      if (!resuming) {
        this.finish(dir, waiting, { end: 'failed', reason: errorMessage(error), usage: [], sessionId: '', fresh: true });
      }
      return !resuming;
    }
    const detached = this.deps.detached?.();
    const events = handle.events(detached)[Symbol.asyncIterator]();
    const failure = await openingFailure(events);
    if (failure !== null) {
      sandbox?.close();
      if (!resuming) {
        this.finish(dir, waiting, { end: 'failed', reason: failure, usage: [], sessionId: '', fresh: true });
      }
      return !resuming;
    }
    waiting.logFrom = 0;
    const live = this.follow(dir, {
      handle,
      events,
      runtime: kind,
      profile: profile.name,
      model,
      effort,
      facts: factsDigest(request.facts),
      waiting: new Map([[OPENING_TURN, waiting]]),
      sandbox,
      detached,
    });
    this.save(dir, live);
    request.onSent?.(handle.process);
    return true;
  }

  private async attached(dir: string, stored: SessionFile<Turn>): Promise<Live<Turn> | null> {
    const session = this.deps.sessionOf(stored.runtime);
    if (!session || stored.process === null || (await checkGroup(stored.process)) !== 'ours') {
      return null;
    }
    const handle = session.attach({ logFile: stored.logFile, process: stored.process });
    const detached = this.deps.detached?.();
    const waiting = stored.pending.map(({ key, turn, logFrom, fresh, files }): [string, Waiting<Turn>] => [
      key,
      { turn, answered: () => undefined, retry: null, logFrom, fresh, files },
    ]);
    return this.follow(dir, {
      handle,
      events: handle.events(detached)[Symbol.asyncIterator](),
      runtime: stored.runtime,
      profile: stored.profile,
      model: stored.model,
      effort: stored.effort,
      facts: stored.facts,
      waiting: new Map(waiting),
      sandbox: null,
      detached,
    });
  }

  private follow(dir: string, opened: Omit<Live<Turn>, 'accepted' | 'closing' | 'following'>): Live<Turn> {
    const live: Live<Turn> = { ...opened, accepted: new Set(), closing: false, following: Promise.resolve() };
    this.live.set(dir, live);
    live.following = this.followed(dir, live)
      .catch((error: unknown) => console.error(`Devyard lost the agent session in ${dir}: ${errorMessage(error)}`))
      .finally(() => live.sandbox?.close());
    return live;
  }

  private async followed(dir: string, live: Live<Turn>): Promise<void> {
    let current: string | null = null;
    let lastError = '';
    for (let next = await live.events.next(); next.done !== true; next = await live.events.next()) {
      const event = next.value;
      if (event.type === 'turn') {
        current = event.id ?? OPENING_TURN;
      } else if (event.type === 'accepted') {
        live.accepted.add(event.id);
      } else if (event.type === 'error') {
        lastError = event.message;
      } else if (event.type === 'message' && current !== null) {
        const files = live.waiting.get(current)?.files;
        if (files) {
          appendAnswer(files, event.text);
        }
      }
      this.mirror(live);
      if (event.type === 'stop') {
        current = null;
        this.stopped(dir, live, event.id ?? OPENING_TURN, {
          end: event.end,
          reason: event.end === 'failed' && lastError !== '' ? lastError : event.reason,
          usage: event.usage,
          sessionId: live.handle.sessionId(),
          fresh: live.waiting.get(event.id ?? OPENING_TURN)?.fresh ?? false,
        });
      }
    }
    if (this.live.get(dir) === live) {
      this.live.delete(dir);
    }
    if (live.detached?.aborted) {
      return;
    }
    this.mirror(live);
    const left = [...live.waiting];
    live.waiting.clear();
    this.save(dir, live);
    for (const [key, waiting] of left) {
      const { retry } = waiting;
      if (retry && !live.closing && key !== OPENING_TURN && !live.accepted.has(key)) {
        void this.enqueue(dir, () => this.deliver(dir, retry, waiting.answered));
      } else {
        this.finish(dir, waiting, {
          end: live.closing ? 'cancelled' : 'lost',
          reason: lastError === '' ? 'the agent session ended before the agent answered' : lastError,
          usage: [],
          sessionId: live.handle.sessionId(),
          fresh: waiting.fresh,
        });
      }
    }
  }

  private mirror(live: Live<Turn>): void {
    for (const { files, logFrom } of live.waiting.values()) {
      if (files) {
        mirrorTurnLog(live.handle.logFile, logFrom, files);
      }
    }
  }

  private stopped(dir: string, live: Live<Turn>, key: string, outcome: TurnOutcome): void {
    const waiting = live.waiting.get(key);
    if (!waiting) {
      return;
    }
    live.waiting.delete(key);
    this.save(dir, live);
    this.finish(dir, waiting, outcome);
  }

  private async closed(live: Live<Turn>): Promise<void> {
    live.closing = true;
    live.handle.send({ type: 'cancel' });
    live.handle.send({ type: 'close' });
    await live.following;
    if (live.handle.process !== null && (await checkGroup(live.handle.process)) === 'ours') {
      await stopGroup(live.handle.process.group, STOP_TIMES);
    }
  }

  private save(dir: string, live: Live<Turn>): void {
    writeSessionFile(dir, {
      runtime: live.runtime,
      profile: live.profile,
      model: live.model,
      effort: live.effort,
      sessionId: live.handle.sessionId(),
      logFile: live.handle.logFile,
      process: live.handle.process,
      facts: live.facts,
      pending: [...live.waiting].map(([key, { turn, logFrom, fresh, files }]) => ({ key, turn, logFrom, fresh, files })),
    });
  }

  private finish(dir: string, waiting: Waiting<Turn>, outcome: TurnOutcome): void {
    this.count(dir, -1);
    try {
      this.deps.onTurnEnd(dir, waiting.turn, outcome);
    } finally {
      waiting.answered();
    }
  }

  private count(dir: string, change: number): void {
    const count = (this.unanswered.get(dir) ?? 0) + change;
    if (count > 0) {
      this.unanswered.set(dir, count);
    } else {
      this.unanswered.delete(dir);
    }
  }
}
