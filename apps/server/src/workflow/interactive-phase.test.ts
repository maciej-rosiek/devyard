import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { evidenceOf } from '../api/item-files.ts';
import { checkGroup } from '../shared/process-group.ts';
import { devyardInShaping, endHosts, runners, stores, until } from './fixtures/interactive-setup.ts';

afterEach(async () => {
  await Promise.all(runners.splice(0).map((runner) => runner.stop()));
  await Promise.all(stores.map(endHosts));
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

function sessionLines(log: string): string[] {
  return log.split('\n').filter((line) => line.startsWith('{"type":"session"'));
}

describe('an interactive phase', () => {
  it('runs the brief and two messages as turns of one session, and an action closes it and moves the item on with the thread and the record', async () => {
    // given
    const { store, itemId, newRunner, worktree, turns, answers } = await devyardInShaping({ flags: ['--contract', 'specified'] });
    const runner = newRunner();
    await runner.tick();
    await until(async () => (await turns('finished')).length === 1);

    // when
    await runner.interactive.talk(itemId, 'Make the header blue', 'local', []);
    await runner.interactive.talk(itemId, 'And a bit bigger', 'local', []);
    await until(async () => (await turns('finished')).length === 3);
    const host = (await turns()).at(-1)?.process;
    await runner.act(itemId, 'done', {}, 'local');
    await runner.tick();

    // then
    const steps = await store.steps.steps(itemId);
    expect(steps.map((step) => [step.phase, step.state, step.outcome])).toEqual([
      ['shaping', 'finished', 'answered'],
      ['shaping', 'finished', 'answered'],
      ['shaping', 'finished', 'answered'],
      ['specifying', 'finished', 'specified'],
    ]);
    expect(steps.slice(0, 3).map((step) => step.promptFile)).toEqual(['shape.md', '', '']);
    expect(steps.slice(0, 3).flatMap((step) => sessionLines(readFileSync(join(step.dir, 'agent.log'), 'utf8')))).toHaveLength(1);
    expect(await answers()).toEqual(expect.arrayContaining([expect.stringContaining('done: specified')]));
    expect((await store.work.item(itemId))?.phase).toBe('done');
    expect(host ? await checkGroup(host) : 'no host').toBe('gone');
    const usage = await store.steps.usageOfItem(itemId);
    expect(usage.filter((row) => steps.slice(0, 3).some((step) => step.id === row.stepId)).map((row) => row.model)).toEqual([
      'session-agent-model',
      'session-agent-model',
      'session-agent-model',
    ]);
    expect(readFileSync(join(worktree, '.devyard', 'thread.md'), 'utf8')).toContain('And a bit bigger');
    expect(existsSync(join(worktree, '.devyard', 'session-record.md'))).toBe(true);
  });

  it('stops a running turn, and runs the next message on the same session', async () => {
    // given
    const { itemId, newRunner, turns, answers, hostLog } = await devyardInShaping();
    const runner = newRunner();
    await runner.tick();
    await until(async () => (await turns('finished')).length === 1);
    await runner.interactive.talk(itemId, 'slow', 'local', []);
    await until(() => hostLog().includes('Starting a long task'));

    // when
    const stopped = await runner.interactive.stop(itemId);
    await runner.interactive.talk(itemId, 'Now the footer', 'local', []);
    await until(async () => (await turns('finished')).length === 2);

    // then
    expect(stopped).toBe(true);
    expect((await turns()).map((step) => [step.state, step.outcome])).toEqual([
      ['finished', 'answered'],
      ['cancelled', 'stopped'],
      ['finished', 'answered'],
    ]);
    expect((await answers())[1]).toContain('A person stopped the turn.');
    expect(sessionLines(hostLog())).toHaveLength(1);
  });

  it('resumes the session in a new host after the host ended, and starts a fresh one with the full context when it cannot', async () => {
    // given
    const { itemId, newRunner, turns, hostLog } = await devyardInShaping();
    const runner = newRunner();
    await runner.tick();
    await until(async () => (await turns('finished')).length === 1);
    const firstHost = (await turns())[0]?.process;
    process.kill(-(firstHost?.group ?? 0), 'SIGKILL');

    // when
    await runner.interactive.talk(itemId, 'Still there?', 'local', []);
    await until(async () => (await turns('finished')).length === 2);
    const [, second] = await turns();
    process.kill(-(second?.process?.group ?? 0), 'SIGKILL');
    rmSync(join(process.env['XDG_CACHE_HOME'] ?? '', 'devyard', 'pi-sessions', second?.sessionId ?? ''), { recursive: true });
    await runner.interactive.talk(itemId, 'And now?', 'local', []);
    await until(async () => (await turns('finished')).length === 3);

    // then
    const [, resumed, fresh] = await turns();
    expect(hostLog(2)).toContain('"resumed":true');
    expect(readFileSync(join(resumed?.dir ?? '', 'prompt.md'), 'utf8')).toContain('The person wrote:\n\nStill there?');
    expect(readFileSync(join(fresh?.dir ?? '', 'prompt.md'), 'utf8')).toContain('This phase ran before');
    expect(readFileSync(join(fresh?.dir ?? '', 'prompt.md'), 'utf8')).toContain('shape DEMO-1 with the person');
    expect([resumed?.promptFile, fresh?.promptFile]).toEqual(['', 'shape.md']);
  });

  it('runs each message as one run that resumes the stored session when the agent keeps no session open', async () => {
    // given
    const { store, itemId, newRunner, turns, answers } = await devyardInShaping({ sessionOf: () => null });
    const runner = newRunner();
    await runner.tick();
    await until(async () => (await turns('finished')).length === 1);

    // when
    await runner.interactive.talk(itemId, 'Make it blue', 'local', []);
    await until(async () => (await turns('finished')).length === 2);

    // then
    const [first, second] = await turns();
    expect(second?.sessionId).toBe(first?.sessionId);
    expect(await answers()).toEqual(['new session, turn 1', 'resumed session, turn 1']);
    expect((await store.steps.usageOfItem(itemId)).map((row) => row.model)).toEqual(['session-agent-model', 'session-agent-model']);
  });

  it('keeps the screenshots that the agent made in a turn with the step of the turn', async () => {
    // given
    const { itemId, newRunner, turns } = await devyardInShaping({ sessionOf: () => null });
    const runner = newRunner();
    await runner.tick();
    await until(async () => (await turns('finished')).length === 1);

    // when
    await runner.interactive.talk(itemId, 'Show it', 'local', []);
    await until(async () => (await turns('finished')).length === 2);

    // then
    expect((await turns('finished')).map((turn) => evidenceOf(turn).map(({ path }) => path))).toEqual([[], ['steps/02-shaping/evidence/page.png']]);
  });

  it('picks a running turn up after a restart of Devyard and finishes it from the session', async () => {
    // given
    const { itemId, newRunner, turns, answers, hostLog, release } = await devyardInShaping();
    const before = newRunner();
    await before.tick();
    await until(async () => (await turns('finished')).length === 1);
    await before.interactive.talk(itemId, 'slow', 'local', []);
    await until(() => hostLog().includes('Starting a long task'));
    await before.stop();

    // when
    const after = newRunner();
    after.start();
    await until(async () => after.isWorkingOn(itemId));
    release();
    await until(async () => (await turns('finished')).length === 2);

    // then
    expect((await turns()).map((step) => step.state)).toEqual(['finished', 'finished']);
    expect((await answers()).at(-1)).toContain('released');
    expect(sessionLines(hostLog())).toHaveLength(1);
  });
});
