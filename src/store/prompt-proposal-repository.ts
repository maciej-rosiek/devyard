import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { PromptProposal } from '../domain/prompt-tuning.ts';
import type { PromptProposalRepository } from '../ports/store.ts';
import type { Database, PromptProposalTable } from './database.ts';
import { appendEvent } from './event-repository.ts';
import { parseEnum, parseJson, toJson } from './json-columns.ts';

function proposalFromRow(row: PromptProposalTable): PromptProposal {
  return {
    id: row.id,
    teamId: row.team_id,
    promptFile: row.prompt_file,
    baseHash: row.base_hash,
    baseContent: row.base_content,
    newContent: row.new_content,
    rationale: row.rationale,
    expectedEffect: row.expected_effect,
    evidence: parseJson.strings(row.evidence, 'prompt_proposals.evidence'),
    state: parseEnum.proposalState(row.state),
    pullRequestUrl: row.pull_request_url,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function proposalToRow(proposal: PromptProposal): PromptProposalTable {
  return {
    id: proposal.id,
    team_id: proposal.teamId,
    prompt_file: proposal.promptFile,
    base_hash: proposal.baseHash,
    base_content: proposal.baseContent,
    new_content: proposal.newContent,
    rationale: proposal.rationale,
    expected_effect: proposal.expectedEffect,
    evidence: toJson(proposal.evidence),
    state: proposal.state,
    pull_request_url: proposal.pullRequestUrl,
    note: proposal.note,
    created_at: proposal.createdAt,
    updated_at: proposal.updatedAt,
  };
}

export function promptProposalRepository(db: Kysely<Database>): PromptProposalRepository {
  return {
    async addProposal(newProposal) {
      const proposal: PromptProposal = { ...newProposal, id: randomUUID() };
      await db.transaction().execute(async (transaction) => {
        await transaction.insertInto('prompt_proposals').values(proposalToRow(proposal)).execute();
        await appendEvent(transaction, proposal.teamId, { type: 'prompts.changed' });
      });
      return proposal;
    },

    async changeProposal(proposalId, changes) {
      return db.transaction().execute(async (transaction) => {
        const row = await transaction.selectFrom('prompt_proposals').selectAll().where('id', '=', proposalId).executeTakeFirst();
        if (row === undefined) {
          throw new Error(`the store has no prompt proposal ${proposalId}`);
        }
        const changed: PromptProposal = { ...proposalFromRow(row), ...changes };
        const { id, ...values } = proposalToRow(changed);
        await transaction.updateTable('prompt_proposals').set(values).where('id', '=', id).execute();
        await appendEvent(transaction, changed.teamId, { type: 'prompts.changed' });
        return changed;
      });
    },

    async proposal(proposalId) {
      const row = await db.selectFrom('prompt_proposals').selectAll().where('id', '=', proposalId).executeTakeFirst();
      return row === undefined ? undefined : proposalFromRow(row);
    },

    async proposals(teamId) {
      const rows = await db.selectFrom('prompt_proposals').selectAll().where('team_id', '=', teamId).orderBy('created_at', 'desc').execute();
      return rows.map(proposalFromRow);
    },

    async lastTuningRun(teamId) {
      const row = await db.selectFrom('prompt_tunings').select('last_run_at').where('team_id', '=', teamId).executeTakeFirst();
      return row?.last_run_at ?? null;
    },

    async markTuningRun(teamId, at) {
      await db
        .insertInto('prompt_tunings')
        .values({ team_id: teamId, last_run_at: at })
        .onConflict((conflict) => conflict.column('team_id').doUpdateSet({ last_run_at: at }))
        .execute();
    },
  };
}
