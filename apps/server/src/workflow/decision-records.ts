import type { DecisionCounts } from '../domain/work.ts';
import { decisionRecords } from './item-docs.ts';
import type { ItemDocsSettings, ItemOfDocs } from './item-docs.ts';

const STATUS_LINE = /^- Status:\s*`?(Open|Answered|Assumed)\b/m;

export function countDecisionRecords(worktreeDir: string, settings: ItemDocsSettings, item: ItemOfDocs): DecisionCounts {
  const counts: DecisionCounts = { open: 0, answered: 0, assumed: 0 };
  for (const record of decisionRecords(worktreeDir, settings, item)) {
    const status = STATUS_LINE.exec(record)?.[1];
    if (status === 'Open') {
      counts.open += 1;
    } else if (status === 'Answered') {
      counts.answered += 1;
    } else if (status === 'Assumed') {
      counts.assumed += 1;
    }
  }
  return counts;
}
