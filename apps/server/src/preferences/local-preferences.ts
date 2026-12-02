import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { availableProfiles, fallbackOf } from '../agents/index.ts';
import type { ProfileAvailability, ProfileListing } from '../agents/index.ts';
import type { AgentPreferences } from '../api/index.ts';
import type { AgentChoice, Team } from '../domain/tenancy.ts';
import { readJsonFile } from '../shared/json-file.ts';

const localFileSchema = z
  .object({
    agent: z.string().optional(),
    model: z.string().optional(),
    effort: z.string().optional(),
    parallelItems: z.number().int().positive().optional(),
  })
  .loose();

type LocalFile = z.infer<typeof localFileSchema>;

export function localPreferences(file: string, oneCommandAgent: string | undefined): AgentPreferences {
  const profilesOfTeam = new Map<string, Promise<ProfileListing>>();

  const read = (): LocalFile => {
    const parsed = readJsonFile(file, localFileSchema);
    if (!parsed) {
      return {};
    }
    if (!parsed.success) {
      throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
    }
    return parsed.data;
  };

  const write = (values: LocalFile) => writeFileSync(file, `${JSON.stringify({ ...read(), ...values }, null, 2)}\n`);

  const choiceOf = (team: Team): AgentChoice => {
    if (oneCommandAgent !== undefined && oneCommandAgent !== '') {
      return { profile: oneCommandAgent, model: '', effort: '' };
    }
    const { agent, model, effort } = read();
    return agent !== undefined && hasProfile(team, agent) ? { profile: agent, model: model ?? '', effort: effort ?? '' } : team.settings.defaultAgent;
  };

  const profilesOf = async (team: Team, developerId: string): Promise<ProfileAvailability[]> => {
    const key = `${team.id}/${developerId}`;
    const cached = profilesOfTeam.get(key) ?? availableProfiles(team.settings.agents, developerId);
    profilesOfTeam.set(key, cached);
    const { profiles, complete } = await cached;
    if (!complete && profilesOfTeam.get(key) === cached) {
      profilesOfTeam.delete(key);
    }
    return profiles;
  };

  return {
    choiceOf,

    parallelItemsOf(team) {
      return read().parallelItems ?? team.settings.limits.parallelItems;
    },

    profilesOf,

    forgetProfiles() {
      profilesOfTeam.clear();
    },

    async fallbackOf(team, developerId) {
      const choice = choiceOf(team);
      const profile = team.settings.agents.find((candidate) => candidate.name === choice.profile);
      const offered = (await profilesOf(team, developerId)).find((candidate) => candidate.name === choice.profile);
      return profile === undefined ? { model: null, effort: null } : fallbackOf(profile, offered?.models ?? [], choice);
    },

    change(team, { agent, parallelItems }) {
      if (agent !== undefined) {
        assertProfile(team, agent);
        write({ agent: agent.profile, model: agent.model, effort: agent.effort });
      }
      if (parallelItems !== undefined) {
        write({ parallelItems });
      }
    },
  };
}

function hasProfile(team: Team, name: string): boolean {
  return team.settings.agents.some((profile) => profile.name === name);
}

function assertProfile(team: Team, choice: AgentChoice): void {
  if (!hasProfile(team, choice.profile)) {
    throw new Error(`the team ${team.slug} has no agent profile '${choice.profile}'`);
  }
}
