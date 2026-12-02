import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { Lease, LeaseHolder, LeaseRepository } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';

const RUNNER_LEASE = 'runner';
const TTL_MS = 30_000;
const RENEW_MS = 10_000;

export interface RunnerLeaseDeps {
  leases: LeaseRepository;
  holder: LeaseHolder;
  now: () => Date;
  startActing(): void;
  stopActing(): Promise<void>;
  onWaiting(other: string): void;
  log(line: string): void;
}

export interface RunnerLease {
  start(): Promise<boolean>;
  renew(): Promise<boolean>;
  stop(): Promise<boolean>;
}

export function thisProcess(): LeaseHolder {
  return { id: randomUUID(), host: hostname(), pid: process.pid };
}

export function describeHolder(holder: LeaseHolder): string {
  return `${holder.host}, pid ${holder.pid}`;
}

function isGone(other: LeaseHolder, self: LeaseHolder): boolean {
  if (other.host !== self.host) {
    return false;
  }
  try {
    process.kill(other.pid, 0);
    return false;
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'ESRCH';
  }
}

async function acquireRunnerLease(leases: LeaseRepository, holder: LeaseHolder, now: Date): Promise<Lease> {
  const lease = await leases.acquire(RUNNER_LEASE, holder, TTL_MS, now);
  if (lease.holder.id === holder.id || !isGone(lease.holder, holder)) {
    return lease;
  }
  return leases.takeOver(RUNNER_LEASE, lease.holder.id, holder, TTL_MS, now);
}

export function runnerLease(deps: RunnerLeaseDeps): RunnerLease {
  let heldUntil: number | null = null;
  let waitingFor: string | null = null;
  let timer: NodeJS.Timeout | null = null;
  let renewing: Promise<boolean> | null = null;

  async function letGo(line: string): Promise<void> {
    heldUntil = null;
    deps.log(line);
    await deps.stopActing();
  }

  async function attempt(): Promise<boolean> {
    try {
      const lease = await acquireRunnerLease(deps.leases, deps.holder, deps.now());
      if (lease.holder.id === deps.holder.id) {
        const wasHeld = heldUntil !== null;
        heldUntil = Date.parse(lease.expiresAt);
        if (!wasHeld) {
          if (waitingFor !== null) {
            deps.log('devyard: the other Devyard stopped running the items; this one runs them now');
          }
          waitingFor = null;
          deps.startActing();
        }
        return true;
      }
      if (heldUntil !== null) {
        waitingFor = lease.holder.id;
        await letGo(
          `devyard: another Devyard (${describeHolder(lease.holder)}) took over the items of this store; this one stopped running them and serves the board only`,
        );
      } else if (waitingFor !== lease.holder.id) {
        waitingFor = lease.holder.id;
        deps.onWaiting(describeHolder(lease.holder));
      }
      return false;
    } catch (error) {
      deps.log(`problem: runner lease: ${errorMessage(error)}`);
      if (heldUntil !== null && deps.now().getTime() + RENEW_MS >= heldUntil) {
        await letGo('devyard: could not renew the runner lease before it runs out; this one stopped running the items and serves the board only');
      }
      return heldUntil !== null;
    }
  }

  function renew(): Promise<boolean> {
    renewing ??= attempt().finally(() => {
      renewing = null;
    });
    return renewing;
  }

  return {
    async start() {
      const held = await renew();
      timer = setInterval(() => void renew(), RENEW_MS);
      return held;
    },
    renew,
    async stop() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      await renewing;
      if (heldUntil === null) {
        return false;
      }
      heldUntil = null;
      await deps.stopActing();
      await deps.leases.release(RUNNER_LEASE, deps.holder.id).catch((error: unknown) => deps.log(`problem: runner lease: ${errorMessage(error)}`));
      return true;
    },
  };
}
