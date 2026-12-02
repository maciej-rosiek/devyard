import type { BoardResponse, ItemCard } from '@devyard/server/api/contract.ts';

export function toggled(selected: string[], key: string, checked: boolean): string[] {
  const without = selected.filter((candidate) => candidate !== key);
  return checked ? [...without, key] : without;
}

export function selectedCards(board: BoardResponse | undefined, selected: string[]): ItemCard[] {
  const active = new Map((board?.items ?? []).filter((card) => card.archived === null).map((card) => [card.key, card]));
  return selected.flatMap((key) => active.get(key) ?? []);
}

function canMergeInto(board: BoardResponse, card: ItemCard): boolean {
  return board.workflows.some((workflow) => workflow.name === card.workflow && workflow.merges);
}

export function defaultMergeTarget(board: BoardResponse, cards: ItemCard[]): string {
  return (cards.find((card) => canMergeInto(board, card)) ?? cards[0])?.key ?? '';
}

function keysOf(cards: ItemCard[]): string {
  return cards.map((card) => card.key).join(', ');
}

export function mergeBlock(board: BoardResponse, cards: ItemCard[], into: string): string | null {
  const target = cards.find((card) => card.key === into);
  if (cards.length < 2 || target === undefined) return 'Select at least two items to merge.';
  if (!canMergeInto(board, target)) {
    const workflow = board.workflows.find((candidate) => candidate.name === target.workflow);
    return `The workflow ${workflow?.title ?? target.workflow} of ${target.key} has no merge step.`;
  }
  const busy = cards.filter((card) => card.activeStep !== null);
  if (busy.length > 0) return `Devyard works on ${keysOf(busy)}; wait until the step ends.`;
  const split = cards.filter((card) => card.key !== into && card.splitInto !== null);
  if (split.length > 0) return `${keysOf(split)} ${split.length === 1 ? 'is' : 'are'} split into items.`;
  return null;
}
