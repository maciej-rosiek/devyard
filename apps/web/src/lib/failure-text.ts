import type { FailureClass } from '@devyard/server/domain/steps.ts';

const FAILURE_TEXTS: Record<FailureClass, string> = {
  auth: 'The agent could not log in to its provider',
  'rate-limit': 'Rate limit of the agent provider; Devyard retries',
  provider: 'Error of the agent provider; Devyard retries',
  timeout: 'Timeout: Devyard stopped the agent',
  runtime: 'Devyard could not run the agent',
  agent: 'The agent failed',
  gate: 'The gate failed',
  other: 'The step failed',
};

const FAILURE_BADGES: Record<FailureClass, string> = {
  auth: 'Login',
  'rate-limit': 'Rate limit',
  provider: 'Provider error',
  timeout: 'Timeout',
  runtime: 'Did not run',
  agent: 'Agent failed',
  gate: 'Gate',
  other: 'Other',
};

export function failureText(failure: FailureClass): string {
  return FAILURE_TEXTS[failure];
}

export function failureBadge(failure: FailureClass): string {
  return FAILURE_BADGES[failure];
}
