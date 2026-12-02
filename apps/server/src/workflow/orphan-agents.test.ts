import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { hostname } from 'node:os';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { STOPPED_STEP_SUMMARY } from '../domain/steps.ts';
import { agentProcessOf } from '../shared/process-group.ts';
import { openStore } from '../store/index.ts';
import { newTestItem, newTestStep, seedTestTeam } from '../store/testing.ts';
import { OrphanAgents } from './orphan-agents.ts';

const sleepers: ChildProcess[] = [];

afterEach(() => {
  for (const sleeper of sleepers.splice(0)) {
    sleeper.kill('SIGKILL');
  }
});

function detachedSleeper(): number {
  const sleeper = spawn('sleep', ['60'], { detached: true, stdio: 'ignore' });
  sleepers.push(sleeper);
  if (sleeper.pid === undefined) {
    throw new Error('sleep did not start');
  }
  return sleeper.pid;
}

function isAlive(group: number): boolean {
  try {
    process.kill(-group, 0);
    return true;
  } catch {
    return false;
  }
}

describe('orphan agents', () => {
  it('a restart picks up the agent that still runs, picks up a step whose process group was reused without it, and fails a step its item left', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    await seedTestTeam(store);
    const running = await store.work.createItem(newTestItem('ACME-1', { phase: 'building' }));
    const reused = await store.work.createItem(newTestItem('ACME-2', { phase: 'building' }));
    const moved = await store.work.createItem(newTestItem('ACME-3', { phase: 'spec-review' }));
    const agent = await agentProcessOf(detachedSleeper());
    const stranger = { group: detachedSleeper(), host: hostname(), leaderStart: 'Thu Jan  1 00:00:00 1970' };
    const runningStep = await store.steps.startStep({ ...newTestStep(running.id), phase: 'building', state: 'running', process: agent });
    const reusedStep = await store.steps.startStep({ ...newTestStep(reused.id), phase: 'building', state: 'running', process: stranger });
    const movedStep = await store.steps.startStep({ ...newTestStep(moved.id), phase: 'building', state: 'running', process: null });
    const problems: string[] = [];
    const orphans = new OrphanAgents({
      store,
      now: () => new Date('2026-11-16T10:00:00Z'),
      report: (_, problem) => problems.push(problem),
      ownedElsewhere: async () => false,
    });

    // when
    await orphans.settle();

    // then
    expect(isAlive(agent.group)).toBe(true);
    expect(isAlive(stranger.group)).toBe(true);
    expect(await orphans.adopt(running, 'building')).toMatchObject({ id: runningStep.id, process: agent });
    expect(await orphans.adopt(reused, 'building')).toMatchObject({ id: reusedStep.id, process: null });
    expect((await store.steps.steps(moved.id)).map((step) => [step.id, step.state, step.summary])).toEqual([
      [movedStep.id, 'failed', [STOPPED_STEP_SUMMARY]],
    ]);
    expect(problems).toEqual([]);
    await store.close();
  });
});
