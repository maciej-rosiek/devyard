import type { ItemDetail } from '@devyard/server/api/contract.ts';
import type { ScoresResponse } from '@devyard/server/api/score-contract.ts';
import { scoreSummary } from '@devyard/server/api/score-summary.ts';
import type { Score } from '@devyard/server/domain/scores.ts';

const DAY = 24 * 60 * 60_000;

const HISTORY: { promptFile: string; promptHash: string; phase: string; model: string; values: number[] }[] = [
  { promptFile: 'build.md', promptHash: '3f2a91c0', phase: 'building', model: 'opus', values: [0.55, 0.62, 0.48, 0.7, 0.58, 0.66] },
  { promptFile: 'build.md', promptHash: '9b41d7e2', phase: 'building', model: 'opus', values: [0.78, 0.84, 0.81] },
  { promptFile: 'specify.md', promptHash: '51c0aa93', phase: 'specifying', model: 'opus', values: [0.88, 0.91, 0.79, 0.86, 0.9] },
  { promptFile: 'review.md', promptHash: '0d7e3b15', phase: 'reviewing', model: 'sonnet', values: [0.72, 0.69, 0.75, 0.81] },
];

function historicScores(now: number): Score[] {
  return HISTORY.flatMap((version, versionIndex) =>
    version.values.map((value, index) => {
      const startedAt = new Date(now - (version.values.length - index + versionIndex * 3) * DAY).toISOString();
      return {
        id: `history-${version.promptHash}-${index}`,
        stepId: `history-step-${version.promptHash}-${index}`,
        itemId: 'history',
        teamId: 'team',
        scorerId: 'quality',
        promptFile: version.promptFile,
        promptHash: version.promptHash,
        phase: version.phase,
        model: version.model,
        state: 'finished',
        score: value,
        criteria: [],
        summary: '',
        promptIssues: [],
        agent: 'claude',
        scorerModel: 'opus',
        inputTokens: null,
        outputTokens: null,
        costUsd: 0.04,
        durationMs: 40_000,
        error: '',
        dir: '',
        startedAt,
        endedAt: startedAt,
        requestedBy: null,
        batchId: null,
      };
    }),
  );
}

export function scoresOf(items: ItemDetail[]): ScoresResponse {
  const current: Score[] = items.flatMap((item) =>
    item.steps.flatMap((step) =>
      step.scores.map((score) => ({
        ...score,
        stepId: step.id,
        itemId: item.key,
        teamId: 'team',
        promptFile: step.promptFile,
        promptHash: '9b41d7e2',
        phase: step.phase,
        model: step.model,
        agent: 'claude',
        scorerModel: 'opus',
        inputTokens: null,
        outputTokens: null,
        durationMs: 40_000,
        dir: '',
        batchId: null,
      })),
    ),
  );
  return scoreSummary([...historicScores(Date.now()), ...current]);
}
