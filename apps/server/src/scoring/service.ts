import { join } from 'node:path';
import type { Score, ScorerSettings } from '../domain/scores.ts';
import type { Step } from '../domain/steps.ts';
import type { Team } from '../domain/tenancy.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';
import { readPrompt, renderPrompt } from '../shared/prompt.ts';
import { scorersOf, scoringCandidates } from './candidates.ts';
import { requestedScores } from './requests.ts';
import type { Candidate } from './candidates.ts';
import { followUpOf } from './follow-up.ts';
import { scoreDirOf, writeScorerInputs } from './inputs.ts';
import { runScorer } from './scorer-run.ts';
import { batchesOf } from './batch.ts';
import type { BatchMember } from './batch.ts';
import { scoreBatch } from './batch-run.ts';
import type { RequestedScore } from './requests.ts';

const MINUTE_MS = 60_000;

export interface ScoringDependencies {
  store: Store;
  agentFor(team: Team, scorer: ScorerSettings): ChosenAgent;
  freeSlots(team: Team): number;
  promptFileOf(team: Team, step: Step): Promise<string>;
  now(): Date;
  onProblem(where: string, error: unknown): void;
}

export interface StepsScoreRequest {
  team: Team;
  stepIds: string[];
  userId: string;
}

export interface QueuedScores {
  queued: number;
  alreadyScoring: number;
}

export interface ScoringService {
  activate(): void;
  requestSteps(request: StepsScoreRequest): Promise<QueuedScores>;
  pass(): Promise<void>;
  running(teamId: string): number;
  stop(): Promise<void>;
}

function sumOf(values: (number | null)[]): number | null {
  const present = values.filter((value) => value !== null);
  return present.length === 0 ? null : present.reduce((total, value) => total + value, 0);
}

export function createScoringService(deps: ScoringDependencies): ScoringService {
  const { store } = deps;
  const runningOfTeam = new Map<string, number>();
  const inFlight = new Set<Promise<void>>();
  let abort = new AbortController();
  let started = false;
  let active = false;
  const launched = new Set<string>();
  let passing: Promise<void> | null = null;

  const running = (teamId: string) => runningOfTeam.get(teamId) ?? 0;

  async function followUpTextOf(team: Team, step: Candidate['step'], requested: boolean) {
    const [itemSteps, messages, item] = await Promise.all([
      store.steps.steps(step.itemId),
      store.work.messages(step.itemId),
      store.work.item(step.itemId),
    ]);
    if (item === undefined) {
      return undefined;
    }
    const followUp = followUpOf({
      step,
      itemSteps,
      messages,
      item,
      now: deps.now().getTime(),
      waitMs: team.settings.scoring.waitForFollowUpMinutes * MINUTE_MS,
    });
    return followUp.known || requested ? followUp.text : undefined;
  }

  async function score(team: Team, { step, scorer }: Candidate, followUp: string, queued: Score | undefined): Promise<void> {
    const agent = deps.agentFor(team, scorer);
    const dir = queued?.dir ?? scoreDirOf(step, scorer.id);
    writeScorerInputs(dir, step, agent.runtime.activity(join(step.dir, 'agent.log')), followUp);
    const promptFile = queued?.promptFile || step.promptFile || (await deps.promptFileOf(team, step));
    const prompt = renderPrompt(readPrompt(team.settings.promptRoot, scorer.prompt), {
      phase: step.phase,
      promptFile,
      homeDir: team.settings.homeDir,
    });
    const started: Score = queued
      ? await store.scores.finishScore(queued.id, {
          state: 'running',
          agent: agent.profile.name,
          scorerModel: agent.model,
          startedAt: deps.now().toISOString(),
        })
      : await store.scores.startScore({
          stepId: step.id,
          itemId: step.itemId,
          teamId: step.teamId,
          scorerId: scorer.id,
          promptFile,
          promptHash: step.promptHash,
          phase: step.phase,
          model: step.model,
          state: 'running',
          score: null,
          criteria: [],
          summary: '',
          promptIssues: [],
          agent: agent.profile.name,
          scorerModel: agent.model,
          inputTokens: null,
          outputTokens: null,
          costUsd: null,
          durationMs: null,
          error: '',
          dir,
          startedAt: deps.now().toISOString(),
          endedAt: null,
          requestedBy: null,
          batchId: null,
        });
    try {
      const { report, run } = await runScorer({ agent, dir, prompt, signal: abort.signal });
      await store.scores.finishScore(started.id, {
        state: 'finished',
        score: report.score,
        criteria: report.criteria,
        summary: report.summary,
        promptIssues: report.promptIssues,
        inputTokens: sumOf(run.usage.map((usage) => usage.inputTokens)),
        outputTokens: sumOf(run.usage.map((usage) => usage.outputTokens)),
        costUsd: sumOf(run.usage.map((usage) => usage.costUsd)),
        durationMs: run.durationMs,
        endedAt: deps.now().toISOString(),
      });
    } catch (error) {
      await store.scores.finishScore(started.id, { state: 'failed', error: errorMessage(error), endedAt: deps.now().toISOString() });
      throw error;
    }
  }

  function launch(team: Team, candidate: Candidate, followUp: string, queued?: Score): void {
    runningOfTeam.set(team.id, running(team.id) + 1);
    if (queued) {
      launched.add(queued.id);
    }
    const work = score(team, candidate, followUp, queued)
      .catch((error: unknown) => deps.onProblem(`scoring ${candidate.step.name}`, error))
      .finally(() => {
        runningOfTeam.set(team.id, running(team.id) - 1);
        inFlight.delete(work);
        if (queued) {
          launched.delete(queued.id);
        }
      });
    inFlight.add(work);
  }

  const hasFreeSlot = (team: Team) => deps.freeSlots(team) - running(team.id) > 0;

  function launchBatch(team: Team, scorer: ScorerSettings, first: BatchMember, rest: BatchMember[]): void {
    const members = [first, ...rest];
    runningOfTeam.set(team.id, running(team.id) + 1);
    members.forEach((member) => launched.add(member.queued.id));
    const work = scoreBatch({
      store,
      team,
      scorer,
      agent: deps.agentFor(team, scorer),
      first,
      rest,
      followUpOf: async (member) => (await followUpTextOf(team, member.step, true)) ?? '',
      now: deps.now,
      signal: abort.signal,
    })
      .catch((error: unknown) => deps.onProblem(`scoring ${members.length} runs`, error))
      .finally(() => {
        runningOfTeam.set(team.id, running(team.id) - 1);
        inFlight.delete(work);
        members.forEach((member) => launched.delete(member.queued.id));
      });
    inFlight.add(work);
  }

  async function runRequested(team: Team, steps: Candidate['step'][], scores: Score[]): Promise<boolean> {
    const members: BatchMember[] = [];
    for (const queued of scores.filter((score) => score.state === 'queued' && !launched.has(score.id))) {
      const step = steps.find((candidate) => candidate.id === queued.stepId);
      if (step === undefined || !team.settings.scoring.scorers.some((candidate) => candidate.id === queued.scorerId)) {
        await store.scores.finishScore(queued.id, {
          state: 'failed',
          error: 'The step or its scorer no longer exists.',
          endedAt: deps.now().toISOString(),
        });
        continue;
      }
      members.push({ queued, step });
    }
    for (const [first, ...rest] of batchesOf(members, team.settings.scoring.batchSize)) {
      const scorer = team.settings.scoring.scorers.find((candidate) => candidate.id === first?.queued.scorerId);
      if (first === undefined || scorer === undefined) {
        continue;
      }
      if (!hasFreeSlot(team)) {
        return false;
      }
      if (rest.length === 0) {
        launch(team, { step: first.step, scorer }, (await followUpTextOf(team, first.step, true)) ?? '', first.queued);
      } else {
        launchBatch(team, scorer, first, rest);
      }
    }
    return true;
  }

  async function passOfTeam(team: Team): Promise<void> {
    const { scoring } = team.settings;
    if (scoring.scorers.length === 0) {
      return;
    }
    const [steps, scores] = await Promise.all([store.steps.teamSteps(team.id), store.scores.scoresOfTeam(team.id)]);
    if (!(await runRequested(team, steps, scores)) || !scoring.enabled) {
      return;
    }
    for (const candidate of scoringCandidates(steps, scores, scoring.scorers)) {
      if (!hasFreeSlot(team)) {
        return;
      }
      const followUp = await followUpTextOf(team, candidate.step, false);
      if (followUp !== undefined) {
        launch(team, candidate, followUp);
      }
    }
  }

  function assertCanScore(team: Team): void {
    if (!active) {
      throw new Error('This Devyard runs no agent: it serves the board only, in view-only mode or while another Devyard runs the items.');
    }
    if (team.settings.scoring.scorers.length === 0) {
      throw new Error('The team has no scorer: add scoring.scorers to its team.yaml.');
    }
  }

  async function queueScores(team: Team, requested: RequestedScore[], userId: string): Promise<void> {
    for (const { step, scorer, attempt } of requested) {
      await store.scores.startScore({
        stepId: step.id,
        itemId: step.itemId,
        teamId: step.teamId,
        scorerId: scorer.id,
        promptFile: step.promptFile || (await deps.promptFileOf(team, step)),
        promptHash: step.promptHash,
        phase: step.phase,
        model: step.model,
        state: 'queued',
        score: null,
        criteria: [],
        summary: '',
        promptIssues: [],
        agent: '',
        scorerModel: '',
        inputTokens: null,
        outputTokens: null,
        costUsd: null,
        durationMs: null,
        error: '',
        dir: scoreDirOf(step, scorer.id, attempt),
        startedAt: deps.now().toISOString(),
        endedAt: null,
        requestedBy: userId,
        batchId: null,
      });
    }
    void passOnce().catch((error: unknown) => deps.onProblem('scoring', error));
  }

  function scoringNow(steps: Candidate['step'][], scores: Score[], scorers: ScorerSettings[]): number {
    return steps.filter((step) =>
      scorersOf(step, scorers).some((scorer) =>
        scores.some((score) => score.stepId === step.id && score.scorerId === scorer.id && (score.state === 'queued' || score.state === 'running')),
      ),
    ).length;
  }

  async function requestSteps({ team, stepIds, userId }: StepsScoreRequest): Promise<QueuedScores> {
    assertCanScore(team);
    const { scorers } = team.settings.scoring;
    const wanted = new Set(stepIds);
    const [teamSteps, scores] = await Promise.all([store.steps.teamSteps(team.id), store.scores.scoresOfTeam(team.id)]);
    const steps = teamSteps.filter((step) => wanted.has(step.id));
    const requested = requestedScores({ steps, scores, scorers });
    await queueScores(team, requested, userId);
    return { queued: requested.length, alreadyScoring: scoringNow(steps, scores, scorers) };
  }

  async function passOfAllTeams(): Promise<void> {
    if (!started) {
      started = true;
      await store.scores.failRunningScores(deps.now().toISOString());
    }
    for (const team of await store.tenancy.allTeams()) {
      await passOfTeam(team).catch((error: unknown) => deps.onProblem(`scoring of ${team.slug}`, error));
    }
  }

  function passOnce(): Promise<void> {
    passing ??= passOfAllTeams().finally(() => {
      passing = null;
    });
    return passing;
  }

  return {
    activate() {
      active = true;
    },
    requestSteps,
    pass: passOnce,
    running,
    async stop() {
      active = false;
      abort.abort();
      await Promise.all(inFlight);
      abort = new AbortController();
    },
  };
}
