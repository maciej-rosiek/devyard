import type { NotifierAdapter } from '../ports/notifier.ts';
import { slackNotifier } from './slack.ts';

const NOTIFIERS: NotifierAdapter[] = [slackNotifier];

export const NOTIFIER_KINDS = NOTIFIERS.map((notifier) => notifier.kind);

export function notifierAdapterFor(kind: string): NotifierAdapter {
  const adapter = NOTIFIERS.find((candidate) => candidate.kind === kind);
  if (!adapter) {
    throw new Error(`Devyard has no notifier '${kind}'. It has: ${NOTIFIER_KINDS.join(', ')}`);
  }
  return adapter;
}
