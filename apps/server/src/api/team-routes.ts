import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { oauthMcpServersOf } from '../domain/agent-tools.ts';
import type { OAuthMcpServer } from '../domain/agent-tools.ts';
import { sandboxWarnings } from '../domain/sandbox.ts';
import type { Team } from '../domain/tenancy.ts';
import { analyticsOf } from './analytics.ts';
import { usableAttachments } from './attachment-routes.ts';
import {
  analyticsRangeQuery,
  bodyOf,
  flagQuery,
  maxScoreQuery,
  messageBody,
  providerLoginBody,
  queryOf,
  runKindQuery,
  runStateQuery,
  runsLimitQuery,
  settingsBody,
  textQuery,
} from './bodies.ts';
import type { AnalyticsResponse, ChatView, ProviderLoginState, RunsResponse, SettingsResponse, SourceView, TriggerView } from './contract.ts';
import type { ApiDeps } from './deps.ts';
import { RUNS_PAGE } from './runs.ts';
import { runsOf } from './runs-of-team.ts';
import type { ScoresResponse } from './score-contract.ts';
import { scoreSummary } from './score-summary.ts';
import { workflowSummary } from './summaries.ts';
import { commandOutcome, requireRole } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

export function teamRoutes(deps: ApiDeps): Hono<TeamEnv> {
  const { store, bus, preferences, chats } = deps;
  const routes = new Hono<TeamEnv>();

  routes.get('/analytics', async (c) => {
    const range = queryOf(c, 'range', analyticsRangeQuery, '7d');
    const response: AnalyticsResponse = await analyticsOf(store, c.get('team'), range, new Date());
    return c.json(response);
  });

  routes.get('/scores', async (c) => {
    const response: ScoresResponse = scoreSummary(await deps.store.scores.scoresOfTeam(c.get('team').id));
    return c.json(response);
  });

  routes.get('/runs', async (c) => {
    const response: RunsResponse = await runsOf(deps, c.get('team'), c.get('user'), {
      state: queryOf(c, 'state', runStateQuery, 'all'),
      kind: queryOf(c, 'kind', runKindQuery, 'all'),
      item: queryOf(c, 'item', textQuery, ''),
      q: queryOf(c, 'q', textQuery, ''),
      prompt: queryOf(c, 'prompt', textQuery, ''),
      maxScore: queryOf(c, 'maxScore', maxScoreQuery, null),
      unscored: queryOf(c, 'unscored', flagQuery, false),
      cursor: queryOf(c, 'cursor', textQuery, ''),
      limit: queryOf(c, 'limit', runsLimitQuery, RUNS_PAGE),
    });
    return c.json(response);
  });

  routes.get('/settings', async (c) => c.json(await settingsOf(deps, c.get('team'), c.get('user').id)));

  routes.put('/settings', async (c) => {
    const request = await bodyOf(c, settingsBody);
    if (request.parallelItems !== undefined) {
      requireRole(c, 'admin');
    }
    const team = c.get('team');
    if (request.agent && !team.settings.agents.some((profile) => profile.name === request.agent?.profile)) {
      throw new HTTPException(400, { message: `The team has no agent profile ${request.agent.profile}.` });
    }
    preferences.change(team, request);
    await store.appendEvent(team.id, { type: 'settings.changed' });
    bus.publish(team.id);
    return c.json(await settingsOf(deps, team, c.get('user').id));
  });

  routes.post('/providers/:provider/login', async (c) => {
    const { domain } = await bodyOf(c, providerLoginBody);
    const state: ProviderLoginState = await deps.providerLogins.start(
      teamProviderOf(c.get('team'), c.req.param('provider')),
      c.get('user').id,
      domain,
    );
    return c.json(state);
  });

  routes.get('/providers/:provider/login', (c) => {
    const state: ProviderLoginState = deps.providerLogins.stateOf(teamProviderOf(c.get('team'), c.req.param('provider')), c.get('user').id);
    return c.json(state);
  });

  routes.post('/mcp-servers/:server/login', async (c) => {
    const state: ProviderLoginState = await deps.mcpServerLogins.start(teamMcpServerOf(c.get('team'), c.req.param('server')), c.get('user').id);
    return c.json(state);
  });

  routes.get('/mcp-servers/:server/login', (c) => {
    const state: ProviderLoginState = deps.mcpServerLogins.stateOf(teamMcpServerOf(c.get('team'), c.req.param('server')), c.get('user').id);
    return c.json(state);
  });

  routes.get('/chats/:scope', async (c) => {
    const view: ChatView = await chats.view(c.get('team'), c.req.param('scope'));
    return c.json(view);
  });

  routes.post('/chats/:scope', async (c) => {
    const request = await bodyOf(c, messageBody);
    const team = c.get('team');
    const scope = c.req.param('scope');
    const attachmentIds = (await usableAttachments(c, deps, request.attachments, null)).map((attachment) => attachment.id);
    await commandOutcome(chats.say(team, scope, c.get('user'), request.text, attachmentIds));
    const view: ChatView = await chats.view(team, scope);
    return c.json(view);
  });

  routes.post('/chats/:scope/stop', async (c) => {
    const team = c.get('team');
    const scope = c.req.param('scope');
    if (!(await commandOutcome(chats.stop(team, scope)))) {
      throw new HTTPException(409, { message: 'The agent answers nothing in this chat.' });
    }
    const view: ChatView = await chats.view(team, scope);
    return c.json(view);
  });

  return routes;
}

function teamProviderOf(team: Team, provider: string): string {
  if (!team.settings.agents.some((profile) => profile.provider === provider)) {
    throw new HTTPException(404, { message: `No agent profile of the team uses the provider ${provider}.` });
  }
  return provider;
}

function teamMcpServerOf(team: Team, name: string): OAuthMcpServer {
  const server = oauthMcpServersOf(team.settings.agents).find((candidate) => candidate.name === name);
  if (server === undefined) {
    throw new HTTPException(404, { message: `The team has no MCP server ${name} with an OAuth login.` });
  }
  return server;
}

async function settingsOf(deps: ApiDeps, team: Team, developerId: string): Promise<SettingsResponse> {
  const [profiles, fallback, sources, watches, workflows, triggers] = await Promise.all([
    deps.preferences.profilesOf(team, developerId),
    deps.preferences.fallbackOf(team, developerId),
    deps.store.intake.sources(team.id),
    deps.store.intake.watches(team.id),
    deps.workflows.workflowsOf(team),
    deps.triggers.triggersOf(team),
  ]);
  const sourceViews: SourceView[] = sources.map((source) => ({
    id: source.id,
    kind: source.kind,
    name: source.name,
    watches: watches
      .filter((watch) => watch.sourceId === source.id)
      .map((watch) => ({
        id: watch.id,
        name: watch.name,
        workflow: watch.workflow,
        autoAccept: watch.autoAccept,
        enabled: watch.enabled,
        filter: watch.filter,
        lastPolledAt: watch.lastPolledAt,
      })),
  }));
  return {
    agent: deps.preferences.choiceOf(team),
    fallback,
    profiles,
    mcpServers: oauthMcpServersOf(team.settings.agents).map((server) => ({
      name: server.name,
      loggedIn: deps.mcpServerLogins.isLoggedIn(server, developerId),
    })),
    parallelItems: deps.preferences.parallelItemsOf(team),
    sources: sourceViews,
    triggers: triggers.map((trigger): TriggerView => ({
      id: trigger.id.slice(team.id.length + 1) || trigger.id,
      name: trigger.name,
      kind: trigger.kind,
      workflow: trigger.workflow,
      enabled: trigger.enabled,
      reachable: trigger.reachable,
      config: trigger.config,
      lastFiredAt: trigger.state.lastFiredAt,
      lastPolledAt: trigger.state.lastPolledAt,
      lastEventAt: trigger.state.lastEventAt,
      problem: trigger.state.problem,
    })),
    workflows: workflows.map(workflowSummary),
    links: team.settings.links,
    sandbox: { kind: team.settings.sandbox.kind, warnings: sandboxWarnings(team.settings.sandbox) },
  };
}
