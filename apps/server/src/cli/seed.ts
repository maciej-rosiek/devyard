import { knownProviderIds } from '../agents/index.ts';
import type { Team, User } from '../domain/tenancy.ts';
import type { Store } from '../ports/store.ts';
import { readSourcesSeed } from '../sources/index.ts';
import { readTriggersSeed } from '../triggers/index.ts';
import type { TeamSeed } from './team-seed.ts';

export async function seedTeams(store: Store, seeds: TeamSeed[], owner: User): Promise<void> {
  const known = await knownProviderIds();
  seeds.forEach(({ organization, team }) => assertProviders(`${organization.slug}/${team.slug}`, team, known));
  await store.tenancy.upsertUser(owner);
  for (const { organization, team, sourcesFile, triggersFile } of seeds) {
    await store.tenancy.upsertOrganization(organization);
    await store.tenancy.upsertTeam(team);
    await store.tenancy.setMembership({ userId: owner.id, scope: { kind: 'organization', organizationId: organization.id }, role: 'owner' });
    if (sourcesFile !== undefined) {
      const { sources, watches } = readSourcesSeed(sourcesFile, team.id);
      for (const [position, source] of sources.entries()) {
        await store.intake.upsertSource(source, position);
      }
      for (const watch of watches) {
        await store.intake.upsertWatch(watch);
      }
    }
    if (triggersFile !== undefined) {
      for (const trigger of readTriggersSeed(triggersFile, team.id)) {
        await store.triggers.upsertTrigger(trigger);
      }
    }
  }
}

function assertProviders(teamPath: string, team: Team, known: string[]): void {
  for (const profile of team.settings.agents) {
    if (profile.declaredProvider === null && !known.includes(profile.provider)) {
      throw new Error(
        `the agent profile ${profile.name} of the team ${teamPath} names the provider '${profile.provider}', which Devyard does not know. ` +
          `Declare it under providers in team.yaml, or use one of: ${[...known].sort().join(', ')}`,
      );
    }
  }
}
