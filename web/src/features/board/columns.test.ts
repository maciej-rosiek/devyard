import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';
import type { BoardResponse, ItemCard } from '../../../../src/api/contract.ts';
import { PullRequestChips } from '../../components/pull-requests.tsx';
import { boardColumns, itemListColumns } from './columns.ts';

function cardOf(key: string, pullRequestStatus: ItemCard['pullRequestStatus']): ItemCard {
  const pullRequests: ItemCard['pullRequests'] =
    pullRequestStatus === null
      ? []
      : [
          {
            url: 'https://github.com/acme/acme-web/pull/7',
            repository: 'acme-web',
            number: 7,
            title: key,
            state: 'open',
            status: pullRequestStatus,
            failedChecks: pullRequestStatus === 'checks-failed' ? ['e2e'] : [],
            reviewDecision: 'review-required',
            observedAt: '2026-11-16T10:00:00Z',
          },
        ];
  return {
    key,
    title: key,
    workflow: 'feature',
    phase: 'code-review',
    phaseTitle: 'Code review',
    lane: 'review',
    repositories: [],
    sourceUrl: '',
    trigger: null,
    activeStep: null,
    reviewPoints: 0,
    decisions: { open: 0, answered: 0, assumed: 0 },
    gate: 'none',
    pullRequestStatus,
    pullRequests,
    sourceUpdate: null,
    splitInto: null,
    splitFrom: null,
    costUsd: 0,
    archived: null,
    updatedAt: '2026-11-16T10:00:00Z',
  };
}

describe('board', () => {
  it('filters the cards whose pull request checks fail, and shows their chips', () => {
    // given
    const board: BoardResponse = { workflows: [], items: [cardOf('ACME-1', 'checks-failed'), cardOf('ACME-2', 'approved'), cardOf('ACME-3', null)] };

    // when
    const review = boardColumns(board, { pullRequest: 'checks-failed' }, 'lane').find((column) => column.lane === 'review');
    const chips = review?.cards.map((card) =>
      renderToStaticMarkup(createElement(PullRequestChips, { pullRequests: card.pullRequests, repositories: card.repositories })),
    );

    // then
    expect(review?.cards.map((card) => card.key)).toEqual(['ACME-1']);
    expect(chips?.[0]).toContain('acme-web#7: Open, checks failing: e2e');
  });

  it('lists the items for the sidebar with the waiting lane first, and filters them by key or title', () => {
    // given
    const board: BoardResponse = {
      workflows: [],
      items: [
        cardOf('ACME-1', null),
        { ...cardOf('ACME-2', null), title: 'Export the report', lane: 'waiting' },
        { ...cardOf('ACME-3', null), lane: 'waiting' },
      ],
    };

    // when
    const columns = itemListColumns(board, 'export');

    // then
    expect(columns.map((column) => column.lane)).toEqual(['waiting', 'working', 'review', 'ready', 'done']);
    expect(columns.flatMap((column) => column.cards.map((card) => card.key))).toEqual(['ACME-2']);
  });
});
