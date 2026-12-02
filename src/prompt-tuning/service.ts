import { join } from 'node:path';
import type { PromptProposal } from '../domain/prompt-tuning.ts';
import type { Team } from '../domain/tenancy.ts';
import type { CodeHost } from '../ports/code-host.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';
import { promptHashOf, readPrompt, renderPrompt } from '../shared/prompt.ts';
import { latestDueMinute, parseCron } from '../shared/cron.ts';
import { applyProposal, currentPrompt, isStale } from './apply.ts';
import { needsTuning, versionScores } from './candidates.ts';
import { writeTuningInputs } from './inputs.ts';
import type { EarlierProposal, ScoredRun } from './inputs.ts';
import { proposalProblem } from './placeholders.ts';
import { runTuner } from './tuner-run.ts';

const EARLIER_PROPOSALS = 5;

export interface PromptTuningDependencies {
  store: Store;
  agentFor(team: Team): ChosenAgent;
  codeHostFor(team: Team): CodeHost;
  runsDir: string;
  now(): Date;
  onProblem(where: string, error: unknown): void;
}

export type TuneResult = { proposal: PromptProposal } | { skipped: string };

export interface PromptTuningService {
  runDue(): Promise<void>;
  tune(team: Team, promptFile: string, force: boolean): Promise<TuneResult>;
  apply(team: Team, proposalId: string): Promise<PromptProposal>;
  reject(team: Team, proposalId: string, note: string): Promise<PromptProposal>;
  markStale(team: Team): Promise<void>;
  isTuning(teamId: string, promptFile: string): boolean;
  stop(): void;
}

export function createPromptTuning(deps: PromptTuningDependencies): PromptTuningService {
  const { store } = deps;
  const tuning = new Set<string>();
  let abort = new AbortController();

  async function scoredRuns(team: Team, promptFile: string, promptHash: string) {
    const version = versionScores(await store.scores.scoresOfTeam(team.id), promptFile, promptHash);
    const runs: ScoredRun[] = await Promise.all(
      version.scores.map(async (score) => {
        const [item, steps] = await Promise.all([store.work.item(score.itemId), store.steps.steps(score.itemId)]);
        return { score, itemKey: item?.key ?? '', stepName: steps.find((step) => step.id === score.stepId)?.name ?? '' };
      }),
    );
    return { version, runs };
  }

  async function earlierProposals(team: Team, promptFile: string): Promise<EarlierProposal[]> {
    const scores = await store.scores.scoresOfTeam(team.id);
    return (await store.proposals.proposals(team.id))
      .filter((proposal) => proposal.promptFile === promptFile && (proposal.state === 'applied' || proposal.state === 'rejected'))
      .toSorted((first, second) => second.createdAt.localeCompare(first.createdAt))
      .slice(0, EARLIER_PROPOSALS)
      .map((proposal) => ({
        proposal,
        before: versionScores(scores, promptFile, proposal.baseHash),
        after: versionScores(scores, promptFile, promptHashOf(proposal.newContent)),
      }));
  }

  async function tuneOnce(team: Team, promptFile: string, force: boolean): Promise<TuneResult> {
    const settings = team.settings.promptTuning;
    const content = currentPrompt(team.settings.promptRoot, promptFile);
    if (content === undefined) {
      return { skipped: `the team has no prompt ${promptFile}` };
    }
    const promptHash = promptHashOf(content);
    const open = (await store.proposals.proposals(team.id)).find(
      (proposal) => proposal.promptFile === promptFile && proposal.state === 'open' && proposal.baseHash === promptHash,
    );
    if (open !== undefined) {
      return { skipped: `${promptFile} has an open proposal` };
    }
    const { version, runs } = await scoredRuns(team, promptFile, promptHash);
    if (version.scores.length === 0 || (!force && !needsTuning(version, settings))) {
      return { skipped: `${promptFile} needs no tuning: ${version.scores.length} scored runs, average ${version.average.toFixed(2)}` };
    }
    const dir = join(deps.runsDir, '_tuning', team.id, `${promptFile.replaceAll('/', '-')}-${deps.now().toISOString().replaceAll(':', '-')}`);
    writeTuningInputs(dir, promptFile, content, runs, await earlierProposals(team, promptFile));
    const prompt = renderPrompt(readPrompt(team.settings.promptRoot, settings.prompt), { promptFile, homeDir: team.settings.homeDir });
    const report = await runTuner(deps.agentFor(team), dir, prompt, abort.signal);
    if (report === undefined) {
      return { skipped: `the tuner proposed no change to ${promptFile}` };
    }
    if (report.promptFile !== promptFile) {
      throw new Error(`the tuner proposed a change to ${report.promptFile}, not to ${promptFile}`);
    }
    const problem = proposalProblem(content, report.newContent);
    if (problem !== undefined) {
      throw new Error(`the proposal for ${promptFile} is not valid: ${problem}`);
    }
    const known = new Set(runs.map((run) => run.score.stepId));
    const now = deps.now().toISOString();
    const proposal = await store.proposals.addProposal({
      teamId: team.id,
      promptFile,
      baseHash: promptHash,
      baseContent: content,
      newContent: report.newContent,
      rationale: report.rationale,
      expectedEffect: report.expectedEffect,
      evidence: report.evidence.filter((stepId) => known.has(stepId)),
      state: 'open',
      pullRequestUrl: '',
      note: '',
      createdAt: now,
      updatedAt: now,
    });
    return { proposal };
  }

  async function tune(team: Team, promptFile: string, force: boolean): Promise<TuneResult> {
    const key = `${team.id}:${promptFile}`;
    if (tuning.has(key)) {
      return { skipped: `${promptFile} is being tuned` };
    }
    tuning.add(key);
    try {
      return await tuneOnce(team, promptFile, force);
    } finally {
      tuning.delete(key);
    }
  }

  async function proposalOf(team: Team, proposalId: string): Promise<PromptProposal> {
    const proposal = await store.proposals.proposal(proposalId);
    if (proposal === undefined || proposal.teamId !== team.id) {
      throw new Error(`the team ${team.slug} has no prompt proposal ${proposalId}`);
    }
    return proposal;
  }

  async function markStale(team: Team): Promise<void> {
    for (const proposal of await store.proposals.proposals(team.id)) {
      if (proposal.state === 'open' && isStale(proposal, team.settings.promptRoot)) {
        await store.proposals.changeProposal(proposal.id, {
          state: 'superseded',
          note: 'The prompt changed after the proposal was made.',
          updatedAt: deps.now().toISOString(),
        });
      }
    }
  }

  async function runDueOfTeam(team: Team): Promise<void> {
    const settings = team.settings.promptTuning;
    if (!settings.enabled || !team.settings.scoring.enabled) {
      return;
    }
    const now = deps.now();
    const last = await store.proposals.lastTuningRun(team.id);
    if (last === null) {
      await store.proposals.markTuningRun(team.id, now.toISOString());
      return;
    }
    const cron = parseCron(settings.cron);
    if (cron === undefined) {
      throw new Error(`the cron '${settings.cron}' of promptTuning is not valid`);
    }
    if (latestDueMinute(cron, settings.timeZone, new Date(last), now) === undefined) {
      return;
    }
    await store.proposals.markTuningRun(team.id, now.toISOString());
    await markStale(team);
    const promptFiles = [...new Set((await store.scores.scoresOfTeam(team.id)).map((score) => score.promptFile))].filter((file) => file !== '');
    for (const promptFile of promptFiles) {
      await tune(team, promptFile, false).catch((error: unknown) => deps.onProblem(`tuning ${promptFile}`, error));
    }
  }

  return {
    async runDue() {
      for (const team of await store.tenancy.allTeams()) {
        await runDueOfTeam(team).catch((error: unknown) => deps.onProblem(`prompt tuning of ${team.slug}`, error));
      }
    },
    tune,
    async apply(team, proposalId) {
      const proposal = await proposalOf(team, proposalId);
      if (proposal.state !== 'open') {
        throw new Error(`the proposal ${proposalId} is ${proposal.state}, not open`);
      }
      const updatedAt = deps.now().toISOString();
      try {
        const result = await applyProposal(proposal, team.settings.promptRoot, team.settings.promptTuning, deps.codeHostFor(team));
        return store.proposals.changeProposal(proposal.id, {
          state: result.state,
          pullRequestUrl: result.state === 'applied' ? result.pullRequestUrl : '',
          note: result.note,
          updatedAt,
        });
      } catch (error) {
        await store.proposals.changeProposal(proposal.id, { note: `Apply failed: ${errorMessage(error)}`, updatedAt });
        throw error;
      }
    },
    async reject(team, proposalId, note) {
      const proposal = await proposalOf(team, proposalId);
      return store.proposals.changeProposal(proposal.id, { state: 'rejected', note, updatedAt: deps.now().toISOString() });
    },
    markStale,
    isTuning: (teamId, promptFile) => tuning.has(`${teamId}:${promptFile}`),
    stop() {
      abort.abort();
      abort = new AbortController();
    },
  };
}
