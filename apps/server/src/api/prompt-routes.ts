import { Hono } from 'hono';
import { z } from 'zod';
import type { Team } from '../domain/tenancy.ts';
import type { PromptTuningService } from '../prompt-tuning/index.ts';
import type { Store } from '../ports/store.ts';
import { bodyOf } from './bodies.ts';
import type { EventBus } from '../ports/source.ts';
import type { PromptsResponse, RejectProposalRequest, TuneRequest, TuneResponse } from './prompt-contract.ts';
import { promptsOf } from './prompt-views.ts';
import { commandOutcome } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

const tuneBody: z.ZodType<TuneRequest> = z.object({ promptFile: z.string().min(1).max(300) });

const rejectBody: z.ZodType<RejectProposalRequest> = z.object({ note: z.string().max(2000).default('') });

interface PromptRouteDeps {
  store: Store;
  bus: EventBus;
  promptTuning: PromptTuningService;
}

async function stepLabels(store: Store, team: Team) {
  const [steps, active, archived] = await Promise.all([
    store.steps.teamSteps(team.id),
    store.work.items(team.id, { archived: false }),
    store.work.items(team.id, { archived: true }),
  ]);
  const keyOf = new Map([...active, ...archived].map((item) => [item.id, item.key]));
  return new Map(steps.map((step) => [step.id, { itemKey: keyOf.get(step.itemId) ?? '', stepName: step.name }]));
}

export function promptRoutes({ store, bus, promptTuning }: PromptRouteDeps) {
  const routes = new Hono<TeamEnv>();

  routes.get('/prompts', async (c) => {
    const team = c.get('team');
    await promptTuning.markStale(team);
    const [scores, proposals, labels] = await Promise.all([
      store.scores.scoresOfTeam(team.id),
      store.proposals.proposals(team.id),
      stepLabels(store, team),
    ]);
    const response: PromptsResponse = promptsOf(team, scores, proposals, labels, (promptFile) => promptTuning.isTuning(team.id, promptFile));
    return c.json(response);
  });

  routes.post('/prompts/tune', async (c) => {
    const team = c.get('team');
    const { promptFile } = await bodyOf(c, tuneBody);
    const result = await commandOutcome(promptTuning.tune(team, promptFile, true));
    bus.publish(team.id);
    const response: TuneResponse =
      'proposal' in result
        ? { proposalId: result.proposal.id, message: 'Devyard proposed a change.' }
        : { proposalId: null, message: result.skipped };
    return c.json(response);
  });

  routes.post('/prompts/proposals/:proposal/apply', async (c) => {
    const team = c.get('team');
    const proposal = await commandOutcome(promptTuning.apply(team, c.req.param('proposal')));
    bus.publish(team.id);
    return c.json({ state: proposal.state, pullRequestUrl: proposal.pullRequestUrl, note: proposal.note });
  });

  routes.post('/prompts/proposals/:proposal/reject', async (c) => {
    const team = c.get('team');
    const { note } = await bodyOf(c, rejectBody);
    const proposal = await commandOutcome(promptTuning.reject(team, c.req.param('proposal'), note));
    bus.publish(team.id);
    return c.json({ state: proposal.state, pullRequestUrl: proposal.pullRequestUrl, note: proposal.note });
  });

  return routes;
}
