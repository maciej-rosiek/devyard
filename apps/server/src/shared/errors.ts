export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class RateLimitError extends Error {
  readonly resetAt: string | null;

  constructor(message: string, resetAt: string | null) {
    super(message);
    this.name = 'RateLimitError';
    this.resetAt = resetAt;
  }
}
