import type { PromptsResponse, ProposalView } from '../../../../src/api/prompt-contract.ts';
import { unifiedDiff } from '../../../../src/shared/line-diff.ts';

const HOUR = 60 * 60_000;

const BUILD_BEFORE = `# Devyard step: build

You run one step of Devyard for the item {itemId}: build round {round}.

## Steps

1. Read the spec and the decision records.
2. Build the change, with tests.
3. When it changes what a user sees, run the UI check.
4. Write \`.devyard/message.md\` and \`.devyard/result.json\`.
`;

const BUILD_AFTER = `# Devyard step: build

You run one step of Devyard for the item {itemId}: build round {round}.

## Steps

1. Read the spec and the decision records.
2. Build the change, with tests.
3. Run the verify command of each changed repository, and fix what fails, before you report.
4. When it changes what a user sees, run the UI check in each mode and theme of the app that the change touches: the standalone app and the portal, light and dark.
5. Write \`.devyard/message.md\` and \`.devyard/result.json\`.
`;

function ago(hours: number): string {
  return new Date(Date.now() - hours * HOUR).toISOString();
}

function buildProposal(): ProposalView {
  return {
    id: 'proposal-build-1',
    promptFile: 'build.md',
    baseHash: '9b41d7e2',
    state: 'open',
    rationale:
      'Three of the six low runs missed a mode of the app in the UI check (the portal, the dark theme), and two failed the gate on a test that the verify command runs. The prompt names neither the modes nor the verify command.',
    expectedEffect: 'Fewer blocking review findings on visible changes, and the gate passes the first time more often.',
    evidence: [
      { stepId: 'step-04-build', itemKey: 'ACME-174', stepName: '04-build', score: 0.52 },
      { stepId: 'step-03-build', itemKey: 'ACME-178', stepName: '03-build', score: 0.48 },
      { stepId: 'step-05-build', itemKey: 'ACME-166', stepName: '05-build', score: 0.55 },
    ],
    pullRequestUrl: '',
    note: '',
    diff: unifiedDiff('build.md', BUILD_BEFORE, BUILD_AFTER),
    words: { before: 50, after: 87 },
    createdAt: ago(5),
    updatedAt: ago(5),
  };
}

export function initialPrompts(): PromptsResponse {
  return {
    tuning: { enabled: true, scoring: true, apply: 'pull-request', cron: '0 7 * * 1', minRuns: 5, threshold: 0.7 },
    prompts: [
      {
        promptFile: 'build.md',
        currentHash: '9b41d7e2',
        exists: true,
        versions: [
          { hash: '9b41d7e2', runs: 6, average: 0.6, low: 3, firstAt: ago(140), lastAt: ago(22), current: true },
          { hash: '3f2a91c0', runs: 9, average: 0.52, low: 6, firstAt: ago(400), lastAt: ago(150), current: false },
        ],
        proposals: [buildProposal()],
        needsTuning: true,
        tuning: false,
      },
      {
        promptFile: 'review.md',
        currentHash: '0d7e3b15',
        exists: true,
        versions: [{ hash: '0d7e3b15', runs: 4, average: 0.74, low: 0, firstAt: ago(300), lastAt: ago(24), current: true }],
        proposals: [],
        needsTuning: false,
        tuning: false,
      },
      {
        promptFile: 'specify.md',
        currentHash: '51c0aa93',
        exists: true,
        versions: [{ hash: '51c0aa93', runs: 6, average: 0.87, low: 0, firstAt: ago(320), lastAt: ago(26), current: true }],
        proposals: [],
        needsTuning: false,
        tuning: false,
      },
    ],
  };
}
