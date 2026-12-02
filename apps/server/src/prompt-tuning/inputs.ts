import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PromptProposal } from '../domain/prompt-tuning.ts';
import type { Score } from '../domain/scores.ts';
import { wordCountOf } from '../shared/prompt.ts';
import type { PromptVersionScores } from './candidates.ts';

const WORST_WITH_ACTIVITY = 3;
const MOST_LOW_RUNS = 10;
const MOST_GOOD_RUNS = 3;
const MAX_FILE_TEXT = 6000;

export const PROPOSAL_FILE = 'proposal.json';

export interface EarlierProposal {
  proposal: PromptProposal;
  before: PromptVersionScores;
  after: PromptVersionScores;
}

export interface ScoredRun {
  score: Score;
  itemKey: string;
  stepName: string;
}

function capped(text: string): string {
  return text.length > MAX_FILE_TEXT ? `${text.slice(0, MAX_FILE_TEXT)}\n...` : text;
}

function fileText(dir: string, name: string): string {
  const file = join(dir, name);
  return existsSync(file) ? capped(readFileSync(file, 'utf8')) : '';
}

function runSection({ score, itemKey, stepName }: ScoredRun, withFiles: boolean): string[] {
  const lines = [
    `## ${itemKey} ${stepName}: score ${score.score?.toFixed(2) ?? '-'} (step id ${score.stepId})`,
    '',
    score.summary,
    '',
    ...score.criteria.map((criterion) => `- ${criterion.name}: ${criterion.score.toFixed(2)}. ${criterion.note}`),
  ];
  if (score.promptIssues.length > 0) {
    lines.push('', 'Prompt issues:', ...score.promptIssues.map((issue) => `- "${issue.quote}": ${issue.problem} Suggestion: ${issue.suggestion}`));
  }
  if (withFiles) {
    lines.push(
      '',
      '### What the agent did',
      '',
      fileText(score.dir, 'activity.md'),
      '',
      '### What followed',
      '',
      fileText(score.dir, 'follow-up.md'),
    );
  }
  return [...lines, ''];
}

function versionLine(label: string, version: PromptVersionScores): string {
  const runs = version.scores.length;
  if (runs === 0) {
    return `${label}: no scored runs.`;
  }
  return `${label}: ${runs} runs, average ${version.average.toFixed(2)}, ${Math.round(version.lowShare * runs)} low.`;
}

function earlierSection({ proposal, before, after }: EarlierProposal): string[] {
  const scores = proposal.state === 'applied' ? `${versionLine('Before', before)} ${versionLine('After', after)}` : versionLine('Before', before);
  return [
    `## ${proposal.createdAt.slice(0, 10)}: ${proposal.state}`,
    '',
    scores,
    `Words: ${wordCountOf(proposal.baseContent)} before, ${wordCountOf(proposal.newContent)} after.`,
    '',
    proposal.rationale,
    '',
    `Expected effect: ${proposal.expectedEffect}`,
    ...(proposal.note === '' ? [] : ['', `Note: ${proposal.note}`]),
    '',
  ];
}

export function writeTuningInputs(dir: string, promptFile: string, content: string, runs: ScoredRun[], earlier: EarlierProposal[]): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'prompt.md'), content);
  const byScore = runs.toSorted((first, second) => (first.score.score ?? 0) - (second.score.score ?? 0));
  const low = byScore.slice(0, MOST_LOW_RUNS);
  const good = byScore
    .toReversed()
    .slice(0, MOST_GOOD_RUNS)
    .filter((run) => !low.includes(run));
  writeFileSync(
    join(dir, 'low-runs.md'),
    [`# The lowest scored runs of ${promptFile}, worst first`, '', ...low.flatMap((run, index) => runSection(run, index < WORST_WITH_ACTIVITY))].join(
      '\n',
    ),
  );
  writeFileSync(
    join(dir, 'good-runs.md'),
    [`# The best scored runs of ${promptFile}`, '', ...good.flatMap((run) => runSection(run, false))].join('\n'),
  );
  writeFileSync(
    join(dir, 'history.md'),
    [
      `# The earlier proposals for ${promptFile}, newest first`,
      '',
      ...(earlier.length === 0 ? ['No earlier proposal.', ''] : earlier.flatMap(earlierSection)),
    ].join('\n'),
  );
}
