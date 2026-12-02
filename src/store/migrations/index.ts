import type { Migration } from 'kysely/migration';
import type { Dialect } from '../database.ts';
import { initialSchema } from './initial-schema.ts';
import { leases } from './leases.ts';
import {
  coveredIssues,
  devyardAuthor,
  eventMarks,
  inboxReads,
  issueHierarchy,
  sourcePositions,
  sourceReports,
  takenOverPullRequests,
  triggers,
} from './intake-and-triggers.ts';
import { attachments, promptProposals, runScores, scoreBatches, scoreRequests } from './scores-and-attachments.ts';
import {
  agentProcesses,
  keptWorktrees,
  notifications,
  pullRequestFacts,
  sourceComments,
  sourceUpdates,
  splits,
  steers,
} from './steps-items-and-notifications.ts';

export function migrations(dialect: Dialect): Record<string, Migration> {
  return {
    '0001-initial-schema': initialSchema(dialect),
    '0002-event-marks': eventMarks,
    '0003-inbox-reads': inboxReads,
    '0004-devyard-author': devyardAuthor,
    '0005-issue-hierarchy': issueHierarchy,
    '0006-covered-issues': coveredIssues,
    '0007-source-reports': sourceReports,
    '0008-taken-over-pull-requests': takenOverPullRequests,
    '0009-source-positions': sourcePositions,
    '0010-triggers': triggers,
    '0011-run-scores': runScores,
    '0012-prompt-proposals': promptProposals,
    '0013-score-requests': scoreRequests(dialect),
    '0014-score-batches': scoreBatches,
    '0015-attachments': attachments,
    '0016-agent-processes': agentProcesses,
    '0017-kept-worktrees': keptWorktrees,
    '0018-pull-request-facts': pullRequestFacts,
    '0019-steers': steers,
    '0020-notifications': notifications,
    '0021-source-updates': sourceUpdates,
    '0022-source-comments': sourceComments,
    '0023-splits': splits,
    '0024-leases': leases,
  };
}
