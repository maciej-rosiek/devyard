import { describe, expect, it } from 'vite-plus/test';
import type { BoardResponse, ItemCard, WorkflowSummary } from '@devyard/server/api/contract.ts';
import { defaultMergeTarget, mergeBlock, selectedCards, toggled } from './selection.ts';

function workflow(name: string, merges: boolean): WorkflowSummary {
  return { name, title: name, description: '', phases: [], splits: merges, merges };
}

function card(key: string, workflowName: string): ItemCard {
  return {
    key,
    title: key,
    workflow: workflowName,
    phase: 'ready',
    phaseTitle: 'Ready',
    lane: 'ready',
    repositories: [],
    sourceUrl: '',
    trigger: null,
    activeStep: null,
    reviewPoints: 0,
    decisions: { open: 0, answered: 0, assumed: 0 },
    gate: 'none',
    pullRequestStatus: null,
    pullRequests: [],
    sourceUpdate: null,
    splitInto: null,
    splitFrom: null,
    costUsd: 0,
    archived: null,
    updatedAt: '2026-11-13T10:00:00Z',
  };
}

describe('board selection', () => {
  it('merges into the first selected item whose workflow can merge, and blocks one that cannot', () => {
    // given
    const board: BoardResponse = {
      workflows: [workflow('chore', false), workflow('feature', true)],
      items: [card('ACME-1', 'chore'), card('ACME-2', 'feature'), card('ACME-3', 'feature')],
    };
    const selected = toggled(toggled(toggled(toggled([], 'ACME-1', true), 'ACME-3', true), 'ACME-2', true), 'ACME-3', false);

    // when
    const cards = selectedCards(board, selected);
    const target = defaultMergeTarget(board, cards);

    // then
    expect(cards.map((selectedCard) => selectedCard.key)).toEqual(['ACME-1', 'ACME-2']);
    expect(target).toBe('ACME-2');
    expect(mergeBlock(board, cards, target)).toBeNull();
    expect(mergeBlock(board, cards, 'ACME-1')).toBe('The workflow chore of ACME-1 has no merge step.');
  });
});
