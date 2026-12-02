import type { BoardResponse, ItemCard } from '../../../../src/api/contract.ts';
import { LANES } from '../../../../src/domain/workflow.ts';
import type { Lane } from '../../../../src/domain/workflow.ts';
import type { PullRequestStatus } from '../../../../src/domain/pull-requests.ts';
import { LANE_TITLES } from '../../components/item-badges.tsx';

export type Grouping = 'lane' | 'phase';

export interface BoardColumn {
  id: string;
  title: string;
  lane: Lane;
  cards: ItemCard[];
}

function newestFirst(left: ItemCard, right: ItemCard): number {
  return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
}

export interface BoardFilter {
  workflow?: string;
  pullRequest?: PullRequestStatus;
}

function activeCards(board: BoardResponse, { workflow, pullRequest }: BoardFilter): ItemCard[] {
  return board.items
    .filter(
      (card) =>
        card.archived === null &&
        (workflow === undefined || card.workflow === workflow) &&
        (pullRequest === undefined || card.pullRequestStatus === pullRequest),
    )
    .sort(newestFirst);
}

export function boardColumns(board: BoardResponse, filter: BoardFilter, grouping: Grouping): BoardColumn[] {
  const { workflow } = filter;
  const cards = activeCards(board, filter);
  if (grouping === 'lane') {
    return LANES.map((lane) => ({ id: lane, title: LANE_TITLES[lane], lane, cards: cards.filter((card) => card.lane === lane) }));
  }
  const phases = board.workflows
    .filter((candidate) => workflow === undefined || candidate.name === workflow)
    .flatMap((candidate) => candidate.phases);
  const uniquePhases = [...new Map(phases.map((phase) => [phase.id, phase])).values()];
  return uniquePhases.map((phase) => ({
    id: phase.id,
    title: phase.title,
    lane: phase.lane,
    cards: cards.filter((card) => card.phase === phase.id),
  }));
}

const ITEM_LIST_LANES: readonly Lane[] = ['waiting', 'working', 'review', 'ready', 'done'];

export function itemListColumns(board: BoardResponse, search: string): BoardColumn[] {
  const query = search.trim().toLowerCase();
  return boardColumns(board, {}, 'lane')
    .sort((left, right) => ITEM_LIST_LANES.indexOf(left.lane) - ITEM_LIST_LANES.indexOf(right.lane))
    .map((column) => ({ ...column, cards: column.cards.filter((card) => `${card.key} ${card.title}`.toLowerCase().includes(query)) }));
}

export function laneNeighbours(board: BoardResponse, key: string): { previous: string | null; next: string | null } {
  const card = board.items.find((candidate) => candidate.key === key);
  if (!card || card.archived !== null) return { previous: null, next: null };
  const lane = activeCards(board, {}).filter((candidate) => candidate.lane === card.lane);
  const index = lane.findIndex((candidate) => candidate.key === key);
  return { previous: lane[index - 1]?.key ?? null, next: lane[index + 1]?.key ?? null };
}
