import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { SessionEvent, SessionHandle, SessionStart } from '../ports/session.ts';
import { scriptedProfile } from './fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from './pi-worker/providers.ts';
import { workerSession } from './worker-session.ts';

vi.stubEnv(TEST_PROVIDERS_VARIABLE, fileURLToPath(new URL('./fixtures/session-agent.ts', import.meta.url)));

function sessionStart(prompt: string): SessionStart {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-worker-session-'));
  mkdirSync(join(dir, '.devyard'));
  return {
    profile: scriptedProfile('session-agent'),
    model: 'session-agent-model',
    effort: '',
    workingDir: dir,
    prompt,
    logFile: join(dir, 'host', 'agent.log'),
  };
}

async function until(handle: SessionHandle, reached: (event: SessionEvent) => boolean): Promise<SessionEvent[]> {
  const seen: SessionEvent[] = [];
  for await (const event of handle.events()) {
    seen.push(event);
    if (reached(event)) {
      return seen;
    }
  }
  throw new Error(`the session ended before the expected event: ${JSON.stringify(seen)}`);
}

async function allEvents(handle: SessionHandle): Promise<SessionEvent[]> {
  const seen: SessionEvent[] = [];
  for await (const event of handle.events()) {
    seen.push(event);
  }
  return seen;
}

const stopOf =
  (id: string | null) =>
  (event: SessionEvent): boolean =>
    event.type === 'stop' && event.id === id;

const longTask = (event: SessionEvent): boolean => event.type === 'activity' && event.line.startsWith('bash: until');

describe('the session of the agent worker', () => {
  it('runs several prompts on one session until it is closed, with the usage of each turn', async () => {
    // given
    const handle = await workerSession.open(sessionStart('say hello'));
    await until(handle, stopOf(null));

    // when
    const second = handle.send({ type: 'prompt', text: 'and again' });
    await until(handle, stopOf(second));
    handle.send({ type: 'close' });
    const events = await allEvents(handle);

    // then
    expect(events.filter((event) => event.type === 'turn')).toEqual([
      { type: 'turn', id: null, origin: 'prompt' },
      { type: 'turn', id: second, origin: 'prompt' },
    ]);
    expect(events).toContainEqual({ type: 'message', text: 'answered: and again' });
    expect(events.filter((event) => event.type === 'stop')).toEqual([
      expect.objectContaining({ id: null, end: 'ended', usage: [expect.objectContaining({ model: 'session-agent-model' })] }),
      expect.objectContaining({ id: second, end: 'ended', usage: [expect.objectContaining({ model: 'session-agent-model' })] }),
    ]);
    expect(events.at(-1)).toEqual({ type: 'exit', code: 0, end: 'close' });
  });

  it('cancels the running turn and runs the next prompt on the same session', async () => {
    // given
    const handle = await workerSession.open(sessionStart('slow'));
    await until(handle, longTask);

    // when
    handle.send({ type: 'cancel' });
    const cancelled = await until(handle, stopOf(null));
    const next = handle.send({ type: 'prompt', text: 'and now' });
    const answered = await until(handle, stopOf(next));

    // then
    expect(cancelled.at(-1)).toMatchObject({ type: 'stop', id: null, end: 'cancelled' });
    expect(answered.at(-1)).toMatchObject({ type: 'stop', id: next, end: 'ended' });
    handle.send({ type: 'close' });
    await allEvents(handle);
  });

  it('steers the running turn live after its tool round', async () => {
    // given
    const start = sessionStart('slow');
    const handle = await workerSession.open(start);
    await until(handle, longTask);

    // when
    writeFileSync(join(start.workingDir, '.devyard', 'steer.md'), 'go left');
    const steer = handle.send({ type: 'steer', text: 'go left' });
    const events = await until(handle, stopOf(null));

    // then
    expect(events).toContainEqual({ type: 'steered', id: steer });
    expect(events).toContainEqual({ type: 'message', text: 'answered: go left' });
    expect(events.filter((event) => event.type === 'turn')).toEqual([{ type: 'turn', id: null, origin: 'prompt' }]);
    handle.send({ type: 'close' });
    await allEvents(handle);
  });

  it('attaches to a running worker after Devyard let go of it', async () => {
    // given
    const opened = await workerSession.open(sessionStart('say hello'));
    await until(opened, stopOf(null));
    const { logFile, process: host } = opened;

    // when
    const attached = workerSession.attach({ logFile, process: host });
    const prompt = attached.send({ type: 'prompt', text: 'again' });
    const events = await until(attached, stopOf(prompt));

    // then
    expect(events[0]).toEqual({ type: 'opened', sessionId: opened.sessionId(), resumed: false });
    expect(events.at(-1)).toMatchObject({ type: 'stop', id: prompt, end: 'ended' });
    attached.send({ type: 'close' });
    await allEvents(attached);
  });

  it('resumes the session in a new worker after the worker died, without taking its commands again', async () => {
    // given
    const start = sessionStart('say hello');
    const first = await workerSession.open(start);
    const earlier = first.send({ type: 'prompt', text: 'again' });
    await until(first, stopOf(earlier));
    process.kill(-(first.process?.group ?? 0), 'SIGKILL');
    await allEvents(first);

    // when
    const second = await workerSession.open({ ...start, prompt: 'check the worktree', resumeSession: first.sessionId() });
    const events = await until(second, (event) => event.type === 'message' && event.text === 'answered: check the worktree');

    // then
    expect(events.filter((event) => event.type === 'opened')).toEqual([
      { type: 'opened', sessionId: first.sessionId(), resumed: false },
      { type: 'opened', sessionId: first.sessionId(), resumed: true },
    ]);
    expect(events.filter((event) => event.type === 'accepted')).toHaveLength(1);
    second.send({ type: 'close' });
    await allEvents(second);
  });
});
