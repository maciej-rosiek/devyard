import { describe, expect, it } from 'vite-plus/test';
import type { LeaseHolder, Store } from '../ports/store.ts';
import { openStore } from '../store/index.ts';
import { describeHolder, runnerLease, thisProcess } from './runner-lease.ts';
import type { RunnerLease } from './runner-lease.ts';

function leaseOf(store: Store, name: string, holder: LeaseHolder, now: () => Date, events: string[]): RunnerLease {
  return runnerLease({
    leases: store.leases,
    holder,
    now,
    startActing: () => events.push(`${name} acts`),
    stopActing: async () => {
      events.push(`${name} stops`);
    },
    onWaiting: (other) => events.push(`${name} waits for ${other}`),
    log: (line) => events.push(`${name}: ${line}`),
  });
}

describe('the runner lease', () => {
  it('lets one Devyard act, keeps the other waiting, and hands over when the first lapses or stops', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    const events: string[] = [];
    let seconds = 0;
    const now = (): Date => new Date(Date.UTC(2026, 10, 13, 10, 0, seconds));
    const firstHolder = thisProcess();
    const first = leaseOf(store, 'first', firstHolder, now, events);
    const secondHolder = thisProcess();
    const second = leaseOf(store, 'second', secondHolder, now, events);

    // when
    await first.start();
    await second.start();
    seconds = 40;
    await second.renew();
    await first.renew();
    await second.stop();
    await first.renew();
    await first.stop();
    await store.close();

    // then
    expect(events).toEqual([
      'first acts',
      `second waits for ${describeHolder(firstHolder)}`,
      'second: devyard: the other Devyard stopped running the items; this one runs them now',
      'second acts',
      `first: devyard: another Devyard (${describeHolder(secondHolder)}) took over the items of this store; this one stopped running them and serves the board only`,
      'first stops',
      'second stops',
      'first: devyard: the other Devyard stopped running the items; this one runs them now',
      'first acts',
      'first stops',
    ]);
  });
});
