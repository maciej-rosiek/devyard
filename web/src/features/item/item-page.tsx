import { RESIZE_FILL } from '../../components/layout/resizable.tsx';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ChevronDown, ChevronUp, ExternalLink, PanelLeftOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ItemCard, ItemDetail } from '../../../../src/api/contract.ts';
import { useActivity, useBoard, useItem, useTeamMutation, useTeamRef } from '../../api/queries.ts';
import { ActiveStepLine, DecisionsBadge, GateBadge, PhaseBadge, ReviewPointsBadge } from '../../components/item-badges.tsx';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { ITEM_LIST_SHORTCUT, useItemListHidden } from '../../components/layout/sidebar-collapse.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState } from '../../components/ui/field.tsx';
import { Tabs } from '../../components/ui/tabs.tsx';
import { Tooltip } from '../../components/ui/tooltip.tsx';
import { formatDate } from '../../lib/format.ts';
import { ItemFileOpener } from '../../lib/markdown.tsx';
import { laneNeighbours } from '../board/columns.ts';
import { ActivityTab } from './activity-tab.tsx';
import { ChangesTab, type FileSelection } from './changes-tab.tsx';
import { ItemList } from './item-list.tsx';
import { ItemProperties } from './item-properties.tsx';
import { inConversation, OverviewTab, waitsForPerson } from './overview-tab.tsx';
import { PAGE_WIDTH } from './page-width.ts';
import { SourceTab } from './source-tab.tsx';
import { SplitFromLink } from './split-children.tsx';
import { StepsTab } from './steps-tab.tsx';
import { ThreadTab } from './thread-tab.tsx';

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function useReadActivityOf(itemKey: string) {
  const activity = useActivity();
  const read = useTeamMutation('readActivity');
  const markRead = read.mutate;
  const marking = read.isPending;
  const unreadHere = (activity.data?.notifications ?? []).some((notification) => !notification.read && notification.itemKey === itemKey);
  useEffect(() => {
    if (unreadHere && !marking) {
      markRead({ params: {}, body: { itemKey } });
    }
  }, [unreadHere, marking, markRead, itemKey]);
}

function useLaneKeys(itemKey: string) {
  const board = useBoard();
  const team = useTeamRef();
  const navigate = useNavigate();
  const neighbours = board.data ? laneNeighbours(board.data, itemKey) : { previous: null, next: null };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      const target = event.key === 'j' ? neighbours.next : event.key === 'k' ? neighbours.previous : null;
      if (target) void navigate({ to: '/$org/$team/items/$key', params: { org: team.organization, team: team.team, key: target } });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [neighbours.next, neighbours.previous, navigate, team]);

  return neighbours;
}

function lastGateResult(item: ItemDetail): ItemCard['gate'] {
  const lastGate = item.steps.findLast((step) => step.gate.length > 0);
  if (!lastGate) return 'none';
  return lastGate.gate.every((check) => check.passed) ? 'passed' : 'failed';
}

const TAB_LIST =
  'mx-auto w-[calc(100%-2rem)] max-w-[1536px] shrink-0 *:whitespace-nowrap max-md:overflow-x-auto max-md:overflow-y-hidden md:w-[calc(100%-4rem)]';
const TAB_PAGE = `${PAGE_WIDTH} pb-6`;

function tabPageOf(tab: string, item: ItemDetail): string {
  if (tab === 'overview' && inConversation(item)) return 'h-full';
  return tab === 'changes' ? `${TAB_PAGE} h-full` : TAB_PAGE;
}

function OverviewLabel({ waiting }: { waiting: boolean }) {
  return (
    <>
      Overview
      {waiting ? <span aria-label="waits for you" className="size-1.5 rounded-full bg-warning" /> : null}
    </>
  );
}

function ItemBody({ item }: { item: ItemDetail }) {
  const running = item.steps.find((step) => step.state === 'running');
  const search = useSearch({ from: '/$org/$team/items/$key' });
  const [tab, setTab] = useState(search.tab ?? (search.file ? 'changes' : search.step ? 'steps' : waitsForPerson(item) ? 'overview' : 'activity'));
  const [selection, setSelection] = useState<FileSelection | null>(search.file ? { kind: 'file', path: search.file } : null);
  const [changesScope, setChangesScope] = useState('');
  const navigate = useNavigate({ from: '/$org/$team/items/$key' });

  const openFile = (path: string) => {
    setSelection({ kind: 'file', path });
    setTab('changes');
  };

  const openChanges = (scope?: string) => {
    if (scope !== undefined) setChangesScope(scope);
    setTab('changes');
  };

  useEffect(() => {
    if (search.file === undefined) return;
    setSelection({ kind: 'file', path: search.file });
    setTab('changes');
    void navigate({ search: (previous) => ({ ...previous, file: undefined }), replace: true });
  }, [search.file, navigate]);

  return (
    <ItemFileOpener value={openFile}>
      <div className="flex min-h-0 flex-1 max-md:flex-col max-md:overflow-y-auto">
        <div {...RESIZE_FILL} className="flex min-w-0 flex-1 flex-col max-md:h-full max-md:flex-none">
          <header className="shrink-0">
            <div className={`${PAGE_WIDTH} pt-6 pb-3`}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-mono text-xs text-muted-foreground">{item.key}</span>
                <PhaseBadge lane={item.phase.lane} title={item.phase.title} />
                <GateBadge gate={lastGateResult(item)} />
                <ReviewPointsBadge count={item.reviewPoints.length} />
                <DecisionsBadge decisions={item.decisions} />
                {item.archived ? <Badge tone="outline">{item.archived.kind === 'settled' ? 'Settled' : 'Dropped'}</Badge> : null}
                {item.splitFrom ? <SplitFromLink parent={item.splitFrom} /> : null}
                {running ? <ActiveStepLine step={running} className="ml-1" /> : null}
              </div>
              <h1 className="mt-2 text-xl leading-snug font-semibold">{item.title}</h1>
            </div>
          </header>
          {item.archived ? (
            <div className="mx-auto mb-3 w-[calc(100%-2rem)] max-w-[1536px] shrink-0 md:w-[calc(100%-4rem)] rounded-lg border border-border bg-muted px-4 py-3">
              <span className="font-medium">{item.archived.kind === 'settled' ? 'Settled' : 'Dropped'}</span> on {formatDate(item.archived.at)} from{' '}
              {item.archived.phase}.{item.archived.note ? <span className="text-muted-foreground"> {item.archived.note}</span> : null} Restore it to
              work on it again.
            </div>
          ) : null}
          <Tabs
            className="min-h-0 flex-1"
            listClassName={TAB_LIST}
            panelClassName="overflow-y-auto"
            value={tab}
            onValueChange={setTab}
            tabs={[
              {
                value: 'overview',
                label: <OverviewLabel waiting={waitsForPerson(item)} />,
                content: <OverviewTab item={item} onOpenFile={openFile} onOpenChanges={openChanges} />,
              },
              { value: 'activity', label: running ? 'Activity (live)' : 'Activity', content: <ActivityTab item={item} /> },
              { value: 'steps', label: `Steps (${item.steps.length})`, content: <StepsTab item={item} focusStep={search.step} /> },
              {
                value: 'changes',
                label: 'Changes',
                content: <ChangesTab item={item} selected={selection} onSelect={setSelection} picked={changesScope} onPick={setChangesScope} />,
              },
              { value: 'thread', label: `Thread (${item.messages.length})`, content: <ThreadTab item={item} /> },
              { value: 'source', label: 'Source issue', content: <SourceTab item={item} /> },
            ].map((tab) => ({ ...tab, content: <div className={tabPageOf(tab.value, item)}>{tab.content}</div> }))}
          />
        </div>
        <ItemProperties item={item} />
      </div>
    </ItemFileOpener>
  );
}

export function ItemPage() {
  const { key } = useParams({ from: '/$org/$team/items/$key' });
  const team = useTeamRef();
  const item = useItem(key);
  const neighbours = useLaneKeys(key);
  useReadActivityOf(key);
  const itemList = useItemListHidden();
  const navigate = useNavigate();
  const goTo = (target: string | null) => {
    if (target) void navigate({ to: '/$org/$team/items/$key', params: { org: team.organization, team: team.team, key: target } });
  };

  return (
    <div className="flex min-h-0 flex-1">
      {itemList.hidden ? null : <ItemList currentKey={key} onHide={itemList.toggle} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title={
            <>
              {itemList.hidden && !itemList.narrow ? (
                <Tooltip content={`Show the items (${ITEM_LIST_SHORTCUT})`}>
                  <Button size="icon" variant="ghost" onClick={itemList.toggle} aria-label="Show the items">
                    <PanelLeftOpen />
                  </Button>
                </Tooltip>
              ) : null}
              <Link
                to={item.data?.archived ? '/$org/$team/archive' : '/$org/$team/board'}
                params={{ org: team.organization, team: team.team }}
                className="text-muted-foreground hover:text-foreground"
              >
                {item.data?.archived ? 'Archive' : 'Board'}
              </Link>
              <span className="text-faint-foreground">/</span>
              <span className="font-mono text-xs">{key}</span>
            </>
          }
        >
          {item.data?.source?.url ? (
            <a
              href={item.data.source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {item.data.source.name}
              <ExternalLink className="size-3" />
            </a>
          ) : null}
          <Tooltip content="Previous card of the lane (k)">
            <Button size="icon" variant="ghost" disabled={!neighbours.previous} onClick={() => goTo(neighbours.previous)} aria-label="Previous card">
              <ChevronUp />
            </Button>
          </Tooltip>
          <Tooltip content="Next card of the lane (j)">
            <Button size="icon" variant="ghost" disabled={!neighbours.next} onClick={() => goTo(neighbours.next)} aria-label="Next card">
              <ChevronDown />
            </Button>
          </Tooltip>
        </PageHeader>
        {item.data ? <ItemBody key={item.data.key} item={item.data} /> : null}
        {item.isPending ? <EmptyState title="Loading the item" /> : null}
        {item.isError ? <EmptyState title="The item did not load">{item.error.message}</EmptyState> : null}
      </div>
    </div>
  );
}
