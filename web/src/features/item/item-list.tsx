import { Link } from '@tanstack/react-router';
import { ChevronRight, CircleAlert, PanelLeftClose, Search } from 'lucide-react';
import { useState } from 'react';
import type { ItemCard } from '../../../../src/api/contract.ts';
import { useBoard, useTeamRef } from '../../api/queries.ts';
import { ElapsedSince, LaneDot } from '../../components/item-badges.tsx';
import { ITEM_LIST_SHORTCUT } from '../../components/layout/sidebar-collapse.ts';
import { useResizablePanel } from '../../components/layout/resizable.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { Tooltip } from '../../components/ui/tooltip.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge, plural } from '../../lib/format.ts';
import { useNow } from '../../lib/use-now.ts';
import { itemListColumns, type BoardColumn } from '../board/columns.ts';
import { useOpenItemListLanes } from '../inbox/open-lanes.ts';

function ItemStatus({ card }: { card: ItemCard }) {
  const now = useNow(30_000);
  if (card.activeStep) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] text-accent">
        <Spinner />
        <ElapsedSince startedAt={card.activeStep.startedAt} />
      </span>
    );
  }
  if (card.decisions.open > 0) {
    return (
      <Tooltip content={plural(card.decisions.open, 'open question', 'open questions')}>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] text-warning">
          <CircleAlert className="size-3" />
          {card.decisions.open}
        </span>
      </Tooltip>
    );
  }
  return <span className="shrink-0 text-[11.5px] text-faint-foreground">{formatAge(card.updatedAt, now)}</span>;
}

function ItemRow({ card, current }: { card: ItemCard; current: boolean }) {
  const team = useTeamRef();
  return (
    <Link
      to="/$org/$team/items/$key"
      params={{ org: team.organization, team: team.team, key: card.key }}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'mx-1.5 my-px block rounded-lg py-1.5 pr-2 pl-2.5 hover:bg-hover',
        current && 'bg-hover shadow-[inset_2px_0_0_var(--foreground)]',
      )}
    >
      <span className="flex items-center gap-2">
        <span className={cn('min-w-0 flex-1 truncate', current && 'font-medium')}>{card.title}</span>
        <ItemStatus card={card} />
      </span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-faint-foreground">
        <span className="font-mono text-[11px]">{card.key}</span>
        <span>·</span>
        <span className="truncate">{card.phaseTitle}</span>
        {card.reviewPoints > 0 ? (
          <>
            <span>·</span>
            <span className="shrink-0 text-violet">{plural(card.reviewPoints, 'point', 'points')}</span>
          </>
        ) : null}
      </span>
    </Link>
  );
}

function LaneGroup({ column, currentKey, open, onToggle }: { column: BoardColumn; currentKey: string; open: boolean; onToggle: () => void }) {
  return (
    <section className="mt-2.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        <LaneDot lane={column.lane} />
        <span>{column.title}</span>
        <span className="ml-auto font-normal text-faint-foreground">{column.cards.length}</span>
      </button>
      {open ? (
        column.cards.length > 0 ? (
          column.cards.map((card) => <ItemRow key={card.key} card={card} current={card.key === currentKey} />)
        ) : (
          <p className="py-1 pl-8 text-xs text-faint-foreground">Nothing here</p>
        )
      ) : null}
    </section>
  );
}

export function ItemList({ currentKey, onHide }: { currentKey: string; onHide: () => void }) {
  const { width, handle } = useResizablePanel({ id: 'item-list', label: 'item list', initial: 280, min: 220, max: 440, edge: 'right' });
  const board = useBoard();
  const openLanes = useOpenItemListLanes();
  const [search, setSearch] = useState('');
  const columns = board.data ? itemListColumns(board.data, search) : [];

  return (
    <>
      <aside style={{ width }} className="flex shrink-0 flex-col border-r border-border bg-sidebar" aria-label="Items">
        <div className="flex items-center gap-1 pt-2.5 pr-2 pb-1 pl-3">
          <span className="flex-1 font-semibold">Items</span>
          <Tooltip content={`Hide the items (${ITEM_LIST_SHORTCUT})`}>
            <button
              type="button"
              onClick={onHide}
              aria-label="Hide the items"
              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
            >
              <PanelLeftClose className="size-4" />
            </button>
          </Tooltip>
        </div>
        <label className="mx-1.5 flex h-8 items-center gap-2 rounded-md px-2 text-muted-foreground focus-within:bg-hover hover:bg-hover">
          <Search className="size-4 shrink-0" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search items"
            className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
        <nav className="min-h-0 flex-1 overflow-y-auto pb-3">
          {columns.map((column) => {
            const open = search.trim() !== '' || openLanes.isOpen(column.id, true);
            return (
              <LaneGroup key={column.id} column={column} currentKey={currentKey} open={open} onToggle={() => openLanes.toggle(column.id, !open)} />
            );
          })}
        </nav>
      </aside>
      {handle}
    </>
  );
}
