interface BackoffDelays {
  firstMs: number;
  longestMs: number;
}

interface Failures {
  count: number;
  retryAt: number;
}

export class ItemBackoff {
  private readonly delays: BackoffDelays;
  private readonly failuresOfItem = new Map<string, Failures>();

  constructor(delays: BackoffDelays) {
    this.delays = delays;
  }

  isWaiting(itemId: string, now: number): boolean {
    return (this.failuresOfItem.get(itemId)?.retryAt ?? 0) > now;
  }

  failed(itemId: string, now: number): number {
    const count = (this.failuresOfItem.get(itemId)?.count ?? 0) + 1;
    const delay = Math.min(this.delays.firstMs * 2 ** (count - 1), this.delays.longestMs);
    this.failuresOfItem.set(itemId, { count, retryAt: now + delay });
    return count;
  }

  forget(itemId: string): void {
    this.failuresOfItem.delete(itemId);
  }
}
