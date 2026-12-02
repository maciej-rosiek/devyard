import { EFFORTS } from '../domain/tenancy.ts';
import type { AgentChoice, AgentProfile, Team } from '../domain/tenancy.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import { hostedAgent } from './hosted-agent.ts';

const MINUTE_MS = 60_000;

export interface AgentFallback {
  model: string | null;
  effort: string | null;
}

export function agentFor(team: Team, choice: AgentChoice, { fast }: { fast: boolean }): ChosenAgent {
  const profile = team.settings.agents.find((candidate) => candidate.name === choice.profile);
  if (!profile) {
    throw new Error(`the team ${team.slug} has no agent profile ${choice.profile}`);
  }
  const model = choice.model === '' ? profile.default.model : choice.model;
  const effort = offeredEffort(profile, choice.effort);
  return {
    runtime: hostedAgent,
    profile,
    model: fast && profile.fast.model !== '' ? profile.fast.model : model,
    effort: fast && profile.fast.effort !== '' ? profile.fast.effort : effort,
    timeoutMs: team.settings.limits.agentTimeoutMinutes * MINUTE_MS,
    quietAfterResultMs: team.settings.limits.quietAfterResultMinutes * MINUTE_MS,
  };
}

export function fallbackOf(profile: AgentProfile, offeredModels: string[], choice: AgentChoice): AgentFallback {
  const effort = offeredEffort(profile, choice.effort);
  return {
    model: choice.model === '' || offeredModels.length === 0 || offeredModels.includes(choice.model) ? null : profile.default.model,
    effort: choice.effort === '' || effort === choice.effort ? null : effort,
  };
}

function offeredEffort(profile: AgentProfile, effort: string): string {
  const known = EFFORTS.some((level) => level === effort);
  const offered = profile.efforts.length === 0 || profile.efforts.includes(effort);
  return effort !== '' && known && offered ? effort : profile.default.effort;
}
