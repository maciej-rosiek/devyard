import { useNavigate, useSearch } from '@tanstack/react-router';
import { GitMerge, Plus } from 'lucide-react';
import { useState } from 'react';
import type { BoardResponse, ItemCard } from '@devyard/server/api/contract.ts';
import { useBoard } from '../../api/queries.ts';
import { PULL_REQUEST_STATUSES } from '@devyard/server/domain/pull-requests.ts';
import { LaneDot } from '../../components/item-badges.tsx';
import { PULL_REQUEST_STATUS_TITLES } from '../../lib/pull-request-text.ts';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState, ErrorText } from '../../components/ui/field.tsx';
import { Select } from '../../components/ui/select.tsx';
import { Segmented } from '../../components/ui/tabs.tsx';
import { boardColumns, type BoardColumn, type Grouping } from './columns.ts';
import { BoardCard } from './item-card.tsx';
import { MergeDialog } from './merge-dialog.tsx';
import { NewItemDialog } from './new-item-dialog.tsx';
import { defaultMergeTarget, mergeBlock, selectedCards, toggled } from './selection.ts';
import { SettleAll } from './settle-all.tsx';

const ALL_WORKFLOWS = '__all__';
const ALL_PULL_REQUESTS = '__all__';
const GROUPINGS = [
  { value: 'lane', label: 'Lanes' },
  { value: 'phase', label: 'Phases' },
] as const;

interface ColumnProps {
  column: BoardColumn;
  grouping: Grouping;
  selected: string[];
  onCheck: (key: string, checked: boolean) => void;
}

function Column({ column, grouping, selected, onCheck }: ColumnProps) {
  return (
    <section className="flex w-0 max-w-80 min-w-56 flex-1 flex-col rounded-xl bg-muted/60">
      <div className="flex h-10 items-center gap-2 px-3">
        <LaneDot lane={column.lane} />
        <span className="font-medium">{column.title}</span>
        <span className="text-xs text-faint-foreground tabular-nums">{column.cards.length}</span>
        <span className="ml-auto">
          <SettleAll column={column} />
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {column.cards.map((card) => (
          <BoardCard
            key={card.key}
            card={card}
            showPhase={grouping === 'lane'}
            checked={selected.includes(card.key)}
            selecting={selected.length > 0}
            onCheck={(checked) => onCheck(card.key, checked)}
          />
        ))}
        {column.cards.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border-strong/60 px-3 py-6 text-center text-xs text-faint-foreground">No item</div>
        ) : null}
      </div>
    </section>
  );
}

interface SelectionBarProps {
  board: BoardResponse;
  cards: ItemCard[];
  onMerge: () => void;
  onClear: () => void;
}

function SelectionBar({ board, cards, onMerge, onClear }: SelectionBarProps) {
  const blocked = mergeBlock(board, cards, defaultMergeTarget(board, cards));
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-4 py-2">
      <span className="text-xs font-medium tabular-nums">{cards.length} selected</span>
      <Button size="sm" variant="primary" disabled={blocked !== null} onClick={onMerge}>
        <GitMerge />
        Merge
      </Button>
      {blocked ? <span className="text-xs text-muted-foreground">{blocked}</span> : null}
      <Button size="sm" variant="ghost" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}

export function BoardPage() {
  const board = useBoard();
  const search = useSearch({ from: '/$org/$team/board' });
  const navigate = useNavigate({ from: '/$org/$team/board' });
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);
  const cards = selectedCards(board.data, selected);
  const check = (key: string, checked: boolean) => setSelected((previous) => toggled(previous, key, checked));
  const grouping = search.group ?? 'lane';
  const columns = board.data ? boardColumns(board.data, { workflow: search.workflow, pullRequest: search.pr }, grouping) : [];

  return (
    <>
      <PageHeader title="Board">
        <Select
          value={search.workflow ?? ALL_WORKFLOWS}
          onChange={(value) => void navigate({ search: (previous) => ({ ...previous, workflow: value === ALL_WORKFLOWS ? undefined : value }) })}
          ariaLabel="Workflow"
          options={[
            { value: ALL_WORKFLOWS, label: 'All workflows' },
            ...(board.data?.workflows ?? []).map((workflow) => ({ value: workflow.name, label: workflow.title })),
          ]}
        />
        <Select
          value={search.pr ?? ALL_PULL_REQUESTS}
          onChange={(value) =>
            void navigate({ search: (previous) => ({ ...previous, pr: PULL_REQUEST_STATUSES.find((status) => status === value) }) })
          }
          ariaLabel="Pull requests"
          options={[
            { value: ALL_PULL_REQUESTS, label: 'All pull requests' },
            ...PULL_REQUEST_STATUSES.map((status) => ({ value: status, label: PULL_REQUEST_STATUS_TITLES[status] })),
          ]}
        />
        <Segmented
          value={grouping}
          options={GROUPINGS}
          onChange={(group) => void navigate({ search: (previous) => ({ ...previous, group: group === 'phase' ? 'phase' : undefined }) })}
        />
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus />
          New item
        </Button>
      </PageHeader>
      {board.isError ? (
        <div className="p-5">
          <ErrorText error={board.error} />
        </div>
      ) : null}
      {board.data && cards.length > 0 ? (
        <SelectionBar board={board.data} cards={cards} onMerge={() => setMerging(true)} onClear={() => setSelected([])} />
      ) : null}
      {board.data && board.data.items.length === 0 ? (
        <EmptyState title="The board is empty">Accept an entry of the inbox, or start an item with the agent.</EmptyState>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
          {columns.map((column) => (
            <Column key={column.id} column={column} grouping={grouping} selected={selected} onCheck={check} />
          ))}
        </div>
      )}
      {board.data && merging && cards.length > 0 ? (
        <MergeDialog board={board.data} cards={cards} onClose={() => setMerging(false)} onMerged={() => setSelected([])} />
      ) : null}
      <NewItemDialog open={creating} onOpenChange={setCreating} workflows={board.data?.workflows ?? []} />
    </>
  );
}
