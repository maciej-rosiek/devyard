import { Hono } from 'hono';
import { z } from 'zod';
import { bodyOf } from './bodies.ts';
import type { RunsScoreFilter, RunsScoreRequest, ScoreQueuedResponse } from './score-contract.ts';
import { RUN_KINDS, RUN_STATES } from './contract.ts';
import { runsOf } from './runs-of-team.ts';
import { ALL_RUNS } from './runs.ts';
import type { ApiDeps } from './deps.ts';
import { commandOutcome } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

const MAX_STEPS_AT_ONCE = 2000;

const runsFilter: z.ZodType<RunsScoreFilter> = z.object({
  state: z.enum([...RUN_STATES, 'all']).default('all'),
  kind: z.enum([...RUN_KINDS, 'all']).default('all'),
  q: z.string().max(200).default(''),
  prompt: z.string().max(200).default(''),
  maxScore: z.number().min(0).max(1).nullable().default(null),
  unscored: z.boolean().default(false),
});

const runsScoreBody: z.ZodType<RunsScoreRequest> = z.union([
  z.object({ stepIds: z.array(z.string().min(1).max(100)).min(1).max(MAX_STEPS_AT_ONCE) }),
  z.object({ filter: runsFilter }),
]);

export function scoreRoutes(deps: Pick<ApiDeps, 'store' | 'bus' | 'scoring' | 'workflows'>): Hono<TeamEnv> {
  const { bus, scoring } = deps;
  const routes = new Hono<TeamEnv>();

  routes.post('/runs/score', async (c) => {
    const team = c.get('team');
    const body = await bodyOf(c, runsScoreBody);
    const stepIds =
      'stepIds' in body
        ? body.stepIds
        : (await runsOf(deps, team, c.get('user'), { ...ALL_RUNS, ...body.filter, limit: MAX_STEPS_AT_ONCE })).runs
            .filter((run) => run.kind !== 'score' && run.scorable)
            .map((run) => run.stepId);
    const response: ScoreQueuedResponse = await commandOutcome(scoring.requestSteps({ team, stepIds, userId: c.get('user').id }));
    bus.publish(team.id);
    return c.json(response, 202);
  });

  return routes;
}
