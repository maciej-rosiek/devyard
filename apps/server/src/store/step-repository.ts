import { randomUUID } from 'node:crypto';
import type { ExpressionBuilder, Kysely } from 'kysely';
import { DAY_LENGTH, dayOf } from '../domain/steps.ts';
import type { Step } from '../domain/steps.ts';
import type { StepRepository, UsageQuery } from '../ports/store.ts';
import type { Database } from './database.ts';
import { appendEvent } from './event-repository.ts';
import { toJson } from './json-columns.ts';
import { stepFromRow, stepToRow, usageFromRow } from './rows.ts';

async function requireStep(db: Kysely<Database>, stepId: string): Promise<Step> {
  const row = await db.selectFrom('steps').selectAll().where('id', '=', stepId).executeTakeFirst();
  if (row === undefined) {
    throw new Error(`the store has no step ${stepId}`);
  }
  return stepFromRow(row);
}

function stepFailed(eb: ExpressionBuilder<Database, 'steps'>) {
  return eb.or([eb('steps.state', '=', 'failed'), eb('steps.failure', 'is not', null)]);
}

function stepDayInRange(eb: ExpressionBuilder<Database, 'steps'>, { from, to }: UsageQuery) {
  const stepDay = eb.fn<string>('substr', [eb.fn.coalesce('steps.ended_at', 'steps.started_at'), eb.lit(1), eb.lit(DAY_LENGTH)]);
  return eb.and([eb(stepDay, '>=', dayOf(from)), eb(stepDay, '<=', dayOf(to))]);
}

export function stepRepository(db: Kysely<Database>): StepRepository {
  return {
    async startStep(newStep) {
      const step: Step = { ...newStep, id: randomUUID() };
      await db.transaction().execute(async (transaction) => {
        await transaction.insertInto('steps').values(stepToRow(step)).execute();
        await appendEvent(transaction, step.teamId, { type: 'step.started', itemId: step.itemId, stepId: step.id });
      });
      return step;
    },

    async finishStep(stepId, changes) {
      return db.transaction().execute(async (transaction) => {
        const finished: Step = { ...(await requireStep(transaction, stepId)), ...changes };
        const { id, ...row } = stepToRow(finished);
        await transaction.updateTable('steps').set(row).where('id', '=', id).execute();
        await appendEvent(transaction, finished.teamId, { type: 'step.finished', itemId: finished.itemId, stepId });
        return finished;
      });
    },

    async touchStep(stepId, lastOutputAt) {
      await db.updateTable('steps').set({ last_output_at: lastOutputAt }).where('id', '=', stepId).execute();
    },

    async announceOutput(stepId, lastOutputAt) {
      await db.transaction().execute(async (transaction) => {
        const step = await requireStep(transaction, stepId);
        await transaction.updateTable('steps').set({ last_output_at: lastOutputAt }).where('id', '=', stepId).execute();
        await appendEvent(transaction, step.teamId, { type: 'step.output', itemId: step.itemId, stepId });
      });
    },

    async recordProcess(stepId, process) {
      await db
        .updateTable('steps')
        .set({ process: toJson(process) })
        .where('id', '=', stepId)
        .execute();
    },

    async recordSteers(stepId, steeredBy) {
      await db
        .updateTable('steps')
        .set({ steered_by: toJson(steeredBy) })
        .where('id', '=', stepId)
        .execute();
    },

    async steps(itemId) {
      const rows = await db.selectFrom('steps').selectAll().where('item_id', '=', itemId).orderBy('started_at').orderBy('name').execute();
      return rows.map(stepFromRow);
    },

    async runningSteps(teamId) {
      const rows = await db
        .selectFrom('steps')
        .selectAll()
        .where('team_id', '=', teamId)
        .where('state', '=', 'running')
        .orderBy('started_at')
        .execute();
      return rows.map(stepFromRow);
    },

    async teamSteps(teamId) {
      const rows = await db
        .selectFrom('steps')
        .selectAll()
        .where('team_id', '=', teamId)
        .orderBy('started_at', 'desc')
        .orderBy('id', 'desc')
        .execute();
      return rows.map(stepFromRow);
    },

    async usageOfTeam(teamId) {
      const rows = await db.selectFrom('usage').selectAll().where('team_id', '=', teamId).execute();
      return rows.map(usageFromRow);
    },

    async recordUsage(usage) {
      if (usage.length === 0) {
        return;
      }
      const steps = await db
        .selectFrom('steps')
        .select(['id', 'ended_at'])
        .where(
          'id',
          'in',
          usage.map(({ stepId }) => stepId),
        )
        .execute();
      const endOfStep = new Map(steps.map((step) => [step.id, step.ended_at]));
      const now = new Date().toISOString();
      await db
        .insertInto('usage')
        .values(
          usage.map((entry) => ({
            id: randomUUID(),
            step_id: entry.stepId,
            item_id: entry.itemId,
            team_id: entry.teamId,
            user_id: entry.userId,
            runtime: entry.runtime,
            model: entry.model,
            input_tokens: entry.inputTokens,
            output_tokens: entry.outputTokens,
            cache_read_tokens: entry.cacheReadTokens,
            cache_write_tokens: entry.cacheWriteTokens,
            cost_usd: entry.costUsd,
            cost_source: entry.costSource,
            turns: entry.turns,
            duration_ms: entry.durationMs,
            day: dayOf(endOfStep.get(entry.stepId) ?? now),
            created_at: now,
          })),
        )
        .execute();
    },

    async usageOfItem(itemId) {
      const rows = await db.selectFrom('usage').selectAll().where('item_id', '=', itemId).orderBy('created_at').execute();
      return rows.map(usageFromRow);
    },

    async usageBuckets({ teamId, from, to }) {
      return db
        .selectFrom('usage')
        .innerJoin('steps', 'steps.id', 'usage.step_id')
        .where('usage.team_id', '=', teamId)
        .where('usage.day', '>=', dayOf(from))
        .where('usage.day', '<=', dayOf(to))
        .groupBy(['usage.day', 'usage.runtime', 'usage.model'])
        .select((eb) => {
          const total = (column: 'input_tokens' | 'output_tokens' | 'cache_read_tokens' | 'cache_write_tokens' | 'cost_usd' | 'duration_ms') =>
            eb.fn.coalesce(eb.fn.sum<number>(`usage.${column}`), eb.lit(0));
          const distinctStepsWhen = (condition: ReturnType<typeof stepFailed>) =>
            eb.fn.count<number>(eb.case().when(condition).then(eb.ref('usage.step_id')).end()).distinct();
          return [
            'usage.day as day',
            'usage.runtime as runtime',
            'usage.model as model',
            total('input_tokens').as('inputTokens'),
            total('output_tokens').as('outputTokens'),
            total('cache_read_tokens').as('cacheReadTokens'),
            total('cache_write_tokens').as('cacheWriteTokens'),
            total('cost_usd').as('costUsd'),
            total('duration_ms').as('durationMs'),
            eb.fn.count<number>('usage.step_id').distinct().as('steps'),
            distinctStepsWhen(stepFailed(eb)).as('failedSteps'),
            distinctStepsWhen(eb.and([eb('usage.input_tokens', 'is', null), eb('usage.output_tokens', 'is', null)])).as('unreportedSteps'),
          ];
        })
        .orderBy('usage.day')
        .orderBy('usage.runtime')
        .orderBy('usage.model')
        .execute();
    },

    async failedSteps(query) {
      const rows = await db
        .selectFrom('steps')
        .selectAll()
        .where('team_id', '=', query.teamId)
        .where((eb) => eb.and([stepFailed(eb), stepDayInRange(eb, query)]))
        .orderBy('started_at', 'desc')
        .execute();
      return rows.map(stepFromRow);
    },
  };
}
