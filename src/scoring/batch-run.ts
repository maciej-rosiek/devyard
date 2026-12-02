import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { ScorerSettings } from '../domain/scores.ts';
import type { Team } from '../domain/tenancy.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';
import { readPrompt, renderPrompt } from '../shared/prompt.ts';
import { BATCH_SCORES_DIR, batchDirOf, batchPrompt, memberDirOf, memberScoreFileOf, usageShare } from './batch.ts';
import type { BatchMember } from './batch.ts';
import { SCORE_FILE, writeScorerInputs } from './inputs.ts';
import { readScoreReportFile, runScorerAgent } from './scorer-run.ts';

export interface BatchScoring {
  store: Store;
  team: Team;
  scorer: ScorerSettings;
  agent: ChosenAgent;
  first: BatchMember;
  rest: BatchMember[];
  followUpOf(member: BatchMember): Promise<string>;
  now(): Date;
  signal: AbortSignal;
}

export async function scoreBatch({ store, team, scorer, agent, first, rest, followUpOf, now, signal }: BatchScoring): Promise<void> {
  const members = [first, ...rest];
  const batchId = randomUUID();
  const dir = batchDirOf(first.step, batchId);
  rmSync(join(dir, BATCH_SCORES_DIR), { recursive: true, force: true });
  mkdirSync(join(dir, BATCH_SCORES_DIR), { recursive: true });
  for (const member of members) {
    writeScorerInputs(
      memberDirOf(dir, member.step.id),
      member.step,
      agent.runtime.activity(join(member.step.dir, 'agent.log')),
      await followUpOf(member),
    );
  }
  const prompt = batchPrompt(
    renderPrompt(readPrompt(team.settings.promptRoot, scorer.prompt), {
      phase: first.step.phase,
      promptFile: first.queued.promptFile,
      homeDir: team.settings.homeDir,
    }),
    members.map((member) => member.step.id),
  );
  const startedAt = now().toISOString();
  for (const member of members) {
    await store.scores.finishScore(member.queued.id, {
      state: 'running',
      agent: agent.profile.name,
      scorerModel: agent.model,
      startedAt,
      batchId,
      dir: memberDirOf(dir, member.step.id),
    });
  }
  const last = members.at(-1) ?? first;
  try {
    const run = await runScorerAgent({ agent, dir, prompt, signal }, memberScoreFileOf(dir, last.step.id));
    const share = usageShare(run, members.length);
    for (const member of members) {
      const file = memberScoreFileOf(dir, member.step.id);
      try {
        const report = readScoreReportFile(file, `${BATCH_SCORES_DIR}/${member.step.id}.json`);
        copyFileSync(file, join(memberDirOf(dir, member.step.id), SCORE_FILE));
        await store.scores.finishScore(member.queued.id, { state: 'finished', ...report, ...share, endedAt: now().toISOString() });
      } catch (error) {
        await store.scores.finishScore(member.queued.id, { state: 'failed', error: errorMessage(error), ...share, endedAt: now().toISOString() });
      }
    }
  } catch (error) {
    for (const member of members) {
      await store.scores.finishScore(member.queued.id, { state: 'failed', error: errorMessage(error), endedAt: now().toISOString() });
    }
    throw error;
  }
}
