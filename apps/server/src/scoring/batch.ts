import { join, resolve } from 'node:path';
import type { Score } from '../domain/scores.ts';
import type { Step } from '../domain/steps.ts';
import type { AgentRunResult } from '../ports/runtime.ts';

export const BATCH_RUNS_DIR = 'runs';

export const BATCH_SCORES_DIR = 'scores';

export interface BatchMember {
  queued: Score;
  step: Step;
}

export interface UsageShare {
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  durationMs: number;
}

export function batchDirOf(step: Step, batchId: string): string {
  return resolve(step.dir, '..', '..', '..', '_scores', batchId);
}

export function memberDirOf(batchDir: string, stepId: string): string {
  return join(batchDir, BATCH_RUNS_DIR, stepId);
}

export function memberScoreFileOf(batchDir: string, stepId: string): string {
  return join(batchDir, BATCH_SCORES_DIR, `${stepId}.json`);
}

export function batchPrompt(prompt: string, stepIds: string[]): string {
  return [
    prompt.trimEnd(),
    '',
    '## This run scores several runs',
    '',
    `The folder \`${BATCH_RUNS_DIR}/\` holds one folder for each run to score, with the files named above: \`${BATCH_RUNS_DIR}/<id>/prompt.md\`, \`result.json\`, \`message.md\`, \`activity.md\` and \`follow-up.md\`.`,
    'Score each run on its own, as the instructions above say, as if it were the only run. Do not compare the runs with each other.',
    `Write the score of each run to \`${BATCH_SCORES_DIR}/<id>.json\`, in the shape that the instructions above give for score.json. Write no score.json.`,
    '',
    'The runs:',
    '',
    ...stepIds.map((stepId) => `- ${stepId}`),
    '',
  ].join('\n');
}

export function batchesOf<T extends { queued: Pick<Score, 'scorerId' | 'promptFile'> }>(members: T[], batchSize: number): T[][] {
  const groups = new Map<string, T[]>();
  for (const member of members) {
    const key = `${member.queued.scorerId}\n${member.queued.promptFile}`;
    groups.set(key, [...(groups.get(key) ?? []), member]);
  }
  return [...groups.values()].flatMap((group) => {
    const batches: T[][] = [];
    for (let start = 0; start < group.length; start += batchSize) {
      batches.push(group.slice(start, start + batchSize));
    }
    return batches;
  });
}

function shareOf(values: (number | null)[], parts: number, round: (value: number) => number): number | null {
  const present = values.filter((value) => value !== null);
  return present.length === 0 ? null : round(present.reduce((total, value) => total + value, 0) / parts);
}

const wholeNumber = (value: number) => Math.round(value);

const asIs = (value: number) => value;

export function usageShare(run: AgentRunResult, parts: number): UsageShare {
  return {
    inputTokens: shareOf(
      run.usage.map((usage) => usage.inputTokens),
      parts,
      wholeNumber,
    ),
    outputTokens: shareOf(
      run.usage.map((usage) => usage.outputTokens),
      parts,
      wholeNumber,
    ),
    costUsd: shareOf(
      run.usage.map((usage) => usage.costUsd),
      parts,
      asIs,
    ),
    durationMs: Math.round(run.durationMs / parts),
  };
}
