import { z } from 'zod';
import type { ChatProposal } from '../domain/chat.ts';
import { readJsonFile } from '../shared/json-file.ts';
import { trimmedText, trimmedTexts } from '../shared/zod-fields.ts';

export const chatProposalSchema = z.union([
  z.object({ kind: z.literal('start'), title: trimmedText, description: trimmedText, repositories: trimmedTexts, workflow: trimmedText }),
  z.object({ kind: z.literal('redirect'), title: trimmedText, description: trimmedText, repositories: trimmedTexts }),
]);

const legacyProposalSchema = z.union([
  z.object({ action: z.literal('start'), itemId: trimmedText, title: trimmedText, description: trimmedText, repositories: trimmedTexts }),
  z.object({ action: z.literal('redirect'), message: trimmedText }),
]);

const proposalFileSchema = z.union([chatProposalSchema, legacyProposalSchema]);

type ProposalFile = z.output<typeof proposalFileSchema>;

export function readProposal(file: string, defaultWorkflow: string): ChatProposal | null {
  try {
    const parsed = readJsonFile(file, proposalFileSchema);
    return parsed?.success ? usable(proposalOf(parsed.data, defaultWorkflow)) : null;
  } catch {
    return null;
  }
}

function proposalOf(proposal: ProposalFile, defaultWorkflow: string): ChatProposal {
  if ('kind' in proposal) {
    return proposal.kind === 'start' ? { ...proposal, workflow: proposal.workflow || defaultWorkflow } : proposal;
  }
  return proposal.action === 'start'
    ? {
        kind: 'start',
        title: proposal.title || proposal.itemId,
        description: proposal.description,
        repositories: proposal.repositories,
        workflow: defaultWorkflow,
      }
    : { kind: 'redirect', title: '', description: proposal.message, repositories: [] };
}

function usable(proposal: ChatProposal): ChatProposal | null {
  const hasContent = proposal.kind === 'start' ? proposal.title !== '' : proposal.title !== '' || proposal.description !== '';
  return hasContent ? proposal : null;
}
