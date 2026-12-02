import { LOW_SCORE } from '../domain/scores.ts';
import type { Score } from '../domain/scores.ts';
import type { PromptProposal } from '../domain/prompt-tuning.ts';
import type { Team } from '../domain/tenancy.ts';
import { currentPrompt, versionScores } from '../prompt-tuning/index.ts';
import { needsTuning } from '../prompt-tuning/index.ts';
import { unifiedDiff } from '../shared/line-diff.ts';
import { promptHashOf, wordCountOf } from '../shared/prompt.ts';
import type { PromptView, PromptVersionView, PromptsResponse, ProposalView } from './prompt-contract.ts';

interface StepLabel {
  itemKey: string;
  stepName: string;
}

function versionsOf(scores: Score[], currentHash: string): PromptVersionView[] {
  const hashes = [...new Set(scores.map((score) => score.promptHash))];
  return hashes
    .map((hash) => {
      const own = scores.filter((score) => score.promptHash === hash && score.state === 'finished' && score.score !== null);
      const values = own.map((score) => score.score ?? 0);
      const times = own.map((score) => score.startedAt).toSorted();
      return {
        hash,
        runs: own.length,
        average: values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length,
        low: values.filter((value) => value < LOW_SCORE).length,
        firstAt: times[0] ?? '',
        lastAt: times.at(-1) ?? '',
        current: hash === currentHash,
      };
    })
    .filter((version) => version.runs > 0)
    .toSorted((first, second) => second.lastAt.localeCompare(first.lastAt));
}

function proposalView(proposal: PromptProposal, scores: Score[], labels: Map<string, StepLabel>): ProposalView {
  return {
    id: proposal.id,
    promptFile: proposal.promptFile,
    baseHash: proposal.baseHash,
    state: proposal.state,
    rationale: proposal.rationale,
    expectedEffect: proposal.expectedEffect,
    evidence: proposal.evidence.map((stepId) => ({
      stepId,
      itemKey: labels.get(stepId)?.itemKey ?? '',
      stepName: labels.get(stepId)?.stepName ?? '',
      score: scores.find((score) => score.stepId === stepId)?.score ?? null,
    })),
    pullRequestUrl: proposal.pullRequestUrl,
    note: proposal.note,
    diff: unifiedDiff(proposal.promptFile, proposal.baseContent, proposal.newContent),
    words: { before: wordCountOf(proposal.baseContent), after: wordCountOf(proposal.newContent) },
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
  };
}

export function promptsOf(
  team: Team,
  scores: Score[],
  proposals: PromptProposal[],
  labels: Map<string, StepLabel>,
  isTuning: (promptFile: string) => boolean,
): PromptsResponse {
  const settings = team.settings.promptTuning;
  const files = [...new Set([...scores.map((score) => score.promptFile), ...proposals.map((proposal) => proposal.promptFile)])]
    .filter((file) => file !== '')
    .sort();
  const prompts: PromptView[] = files.map((promptFile) => {
    const content = currentPrompt(team.settings.promptRoot, promptFile);
    const currentHash = content === undefined ? '' : promptHashOf(content);
    const own = scores.filter((score) => score.promptFile === promptFile);
    return {
      promptFile,
      currentHash,
      exists: content !== undefined,
      versions: versionsOf(own, currentHash),
      proposals: proposals.filter((proposal) => proposal.promptFile === promptFile).map((proposal) => proposalView(proposal, scores, labels)),
      needsTuning: currentHash !== '' && needsTuning(versionScores(scores, promptFile, currentHash), settings),
      tuning: isTuning(promptFile),
    };
  });
  return {
    tuning: {
      enabled: settings.enabled,
      scoring: team.settings.scoring.enabled,
      apply: settings.apply,
      cron: settings.cron,
      minRuns: settings.minRuns,
      threshold: settings.threshold,
    },
    prompts,
  };
}
