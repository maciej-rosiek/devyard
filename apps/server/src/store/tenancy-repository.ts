import type { Kysely } from 'kysely';
import { ROLES } from '../domain/tenancy.ts';
import type { TenancyRepository } from '../ports/store.ts';
import type { Database } from './database.ts';
import { toJson } from './json-columns.ts';
import { membershipFromRow, teamFromRow } from './rows.ts';

export function tenancyRepository(db: Kysely<Database>): TenancyRepository {
  function membershipScopes(userId: string, kind: 'organization' | 'team') {
    return db.selectFrom('memberships').select('scope_id').where('user_id', '=', userId).where('scope_kind', '=', kind);
  }

  return {
    async upsertOrganization({ id, slug, name }) {
      await db
        .insertInto('organizations')
        .values({ id, slug, name })
        .onConflict((conflict) => conflict.column('id').doUpdateSet({ slug, name }))
        .execute();
    },

    async upsertTeam({ id, organizationId, slug, name, settings }) {
      const row = { organization_id: organizationId, slug, name, settings: toJson(settings) };
      await db
        .insertInto('teams')
        .values({ id, ...row })
        .onConflict((conflict) => conflict.column('id').doUpdateSet(row))
        .execute();
    },

    async upsertUser({ id, email, name }) {
      await db
        .insertInto('users')
        .values({ id, email, name })
        .onConflict((conflict) => conflict.column('id').doUpdateSet({ email, name }))
        .execute();
    },

    async setMembership({ userId, scope, role }) {
      const scopeId = scope.kind === 'organization' ? scope.organizationId : scope.teamId;
      await db
        .insertInto('memberships')
        .values({ user_id: userId, scope_kind: scope.kind, scope_id: scopeId, role })
        .onConflict((conflict) => conflict.columns(['user_id', 'scope_kind', 'scope_id']).doUpdateSet({ role }))
        .execute();
    },

    async organizationsOf(userId) {
      return db
        .selectFrom('organizations')
        .selectAll()
        .where((where) =>
          where.or([
            where('id', 'in', membershipScopes(userId, 'organization')),
            where('id', 'in', db.selectFrom('teams').select('organization_id').where('id', 'in', membershipScopes(userId, 'team'))),
          ]),
        )
        .orderBy('name')
        .execute();
    },

    async teamsOf(userId) {
      const rows = await db
        .selectFrom('teams')
        .selectAll()
        .where((where) =>
          where.or([where('id', 'in', membershipScopes(userId, 'team')), where('organization_id', 'in', membershipScopes(userId, 'organization'))]),
        )
        .orderBy('name')
        .execute();
      return rows.map(teamFromRow);
    },

    async teamBySlug(organizationSlug, teamSlug) {
      const row = await db
        .selectFrom('teams')
        .innerJoin('organizations', 'organizations.id', 'teams.organization_id')
        .selectAll('teams')
        .where('organizations.slug', '=', organizationSlug)
        .where('teams.slug', '=', teamSlug)
        .executeTakeFirst();
      return row === undefined ? undefined : teamFromRow(row);
    },

    async organization(organizationId) {
      return db.selectFrom('organizations').selectAll().where('id', '=', organizationId).executeTakeFirst();
    },

    async team(teamId) {
      const row = await db.selectFrom('teams').selectAll().where('id', '=', teamId).executeTakeFirst();
      return row === undefined ? undefined : teamFromRow(row);
    },

    async allTeams() {
      const rows = await db.selectFrom('teams').selectAll().orderBy('name').execute();
      return rows.map(teamFromRow);
    },

    async roleIn(userId, team) {
      const rows = await db
        .selectFrom('memberships')
        .selectAll()
        .where('user_id', '=', userId)
        .where((where) =>
          where.or([
            where.and([where('scope_kind', '=', 'team'), where('scope_id', '=', team.id)]),
            where.and([where('scope_kind', '=', 'organization'), where('scope_id', '=', team.organizationId)]),
          ]),
        )
        .execute();
      return rows
        .map((row) => membershipFromRow(row).role)
        .sort((first, second) => ROLES.indexOf(first) - ROLES.indexOf(second))
        .at(0);
    },
  };
}
