import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Score } from '../domain/scores.ts';
import type { ScoreRepository } from '../ports/store.ts';
import type { Database, ScoreTable } from './database.ts';
import { appendEvent } from './event-repository.ts';
import { parseEnum, parseJson, toJson } from './json-columns.ts';

const STOPPED = 'Devyard stopped during this scoring run.';

function scoreFromRow(row: ScoreTable): Score {
  return {
    id: row.id,
    stepId: row.step_id,
    itemId: row.item_id,
    teamId: row.team_id,
    scorerId: row.scorer_id,
    promptFile: row.prompt_file,
    promptHash: row.prompt_hash,
    phase: row.phase,
    model: row.model,
    state: parseEnum.scoreState(row.state),
    score: row.score,
    criteria: parseJson.scoreCriteria(row.criteria),
    summary: row.summary,
    promptIssues: parseJson.promptIssues(row.prompt_issues),
    agent: row.agent,
    scorerModel: row.scorer_model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    costUsd: row.cost_usd,
    durationMs: row.duration_ms,
    error: row.error,
    dir: row.dir,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    requestedBy: row.requested_by,
    batchId: row.batch_id,
  };
}

function scoreToRow(score: Score): ScoreTable {
  return {
    id: score.id,
    step_id: score.stepId,
    item_id: score.itemId,
    team_id: score.teamId,
    scorer_id: score.scorerId,
    prompt_file: score.promptFile,
    prompt_hash: score.promptHash,
    phase: score.phase,
    model: score.model,
    state: score.state,
    score: score.score,
    criteria: toJson(score.criteria),
    summary: score.summary,
    prompt_issues: toJson(score.promptIssues),
    agent: score.agent,
    scorer_model: score.scorerModel,
    input_tokens: score.inputTokens,
    output_tokens: score.outputTokens,
    cost_usd: score.costUsd,
    duration_ms: score.durationMs,
    error: score.error,
    dir: score.dir,
    started_at: score.startedAt,
    ended_at: score.endedAt,
    requested_by: score.requestedBy,
    batch_id: score.batchId,
  };
}

export function scoreRepository(db: Kysely<Database>): ScoreRepository {
  return {
    async startScore(newScore) {
      const score: Score = { ...newScore, id: randomUUID() };
      await db.transaction().execute(async (transaction) => {
        await transaction.insertInto('scores').values(scoreToRow(score)).execute();
        await appendEvent(transaction, score.teamId, { type: 'score.changed', itemId: score.itemId, stepId: score.stepId });
      });
      return score;
    },

    async finishScore(scoreId, changes) {
      return db.transaction().execute(async (transaction) => {
        const row = await transaction.selectFrom('scores').selectAll().where('id', '=', scoreId).executeTakeFirst();
        if (row === undefined) {
          throw new Error(`the store has no score ${scoreId}`);
        }
        const finished: Score = { ...scoreFromRow(row), ...changes };
        const { id, ...values } = scoreToRow(finished);
        await transaction.updateTable('scores').set(values).where('id', '=', id).execute();
        await appendEvent(transaction, finished.teamId, { type: 'score.changed', itemId: finished.itemId, stepId: finished.stepId });
        return finished;
      });
    },

    async scoresOfTeam(teamId) {
      const rows = await db.selectFrom('scores').selectAll().where('team_id', '=', teamId).orderBy('started_at').execute();
      return rows.map(scoreFromRow);
    },

    async scoresOfItem(itemId) {
      const rows = await db.selectFrom('scores').selectAll().where('item_id', '=', itemId).orderBy('started_at').execute();
      return rows.map(scoreFromRow);
    },

    async failRunningScores(endedAt) {
      await db.updateTable('scores').set({ state: 'failed', error: STOPPED, ended_at: endedAt }).where('state', '=', 'running').execute();
    },
  };
}
