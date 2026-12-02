import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ArchiveRestore, ChevronRight, ExternalLink, Inbox, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { InboxEntryView } from '@devyard/server/api/contract.ts';
import { needsSourceRead } from '@devyard/server/domain/work.ts';
import type { InboxState, SourceUpdateAnswer } from '@devyard/server/domain/work.ts';
import { useInbox, useTeamMutation, useTeamRef } from '../../api/queries.ts';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { RESIZE_FILL, useResizablePanel } from '../../components/layout/resizable.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState, ErrorText, Label } from '../../components/ui/field.tsx';
import { Select } from '../../components/ui/select.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { Segmented } from '../../components/ui/tabs.tsx';
import { SourceComments } from '../../components/source-comments.tsx';
import { SourceUpdateConfirm } from '../../components/source-update-confirm.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge, formatValue } from '../../lib/format.ts';
import { Markdown } from '../../lib/markdown.tsx';
import { useNow } from '../../lib/use-now.ts';
import { sourceUpdateConfirmation } from '../../lib/source-update-text.ts';
import { EntryTree } from './entry-tree.tsx';
import { FilterMenu } from './filter-menu.tsx';
import { filterEntries, statusCounts, useInboxFilter } from './inbox-filter.ts';
import { SelectionBar, useWorkflowChoice } from './selection-bar.tsx';
import { laneGroups, lanesAreGroups } from './lane-groups.ts';
import type { LaneGroup } from './lane-groups.ts';
import { useOpenLanes } from './open-lanes.ts';

const STATES = [
  { value: 'new', label: 'New' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'dismissed', label: 'Dismissed' },
] as const;

function LaneSection({ group, open, onToggle, children }: { group: LaneGroup; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="sticky top-0 z-10 flex w-full cursor-pointer items-center gap-2 border-b border-border bg-background px-3 py-2 text-left text-xs font-medium hover:bg-hover/60"
      >
        <ChevronRight className={cn('size-3.5 text-muted-foreground transition-transform', open && 'rotate-90')} />
        <span>{group.title}</span>
        <Badge tone="neutral">{group.count}</Badge>
      </button>
      {open ? children : null}
    </section>
  );
}

function EntryDescription({ entry }: { entry: InboxEntryView }) {
  const read = useTeamMutation('readInboxEntry');
  const now = useNow(30_000);
  const stale = needsSourceRead(entry);
  const readEntry = read.mutate;

  useEffect(() => {
    if (stale && read.isIdle) {
      readEntry({ params: { entry: entry.id }, body: {} });
    }
  }, [entry.id, stale, read.isIdle, readEntry]);

  const reading = read.isPending;
  return (
    <div className="flex flex-col gap-3">
      {entry.body.trim() !== '' ? (
        <Markdown text={entry.body} sourceUrl={entry.url} />
      ) : reading ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <Spinner /> Reading the issue from {entry.sourceName}
        </p>
      ) : stale ? null : (
        <p className="text-muted-foreground">The issue has no description.</p>
      )}
      <ErrorText error={read.error} />
      <div className="flex items-center gap-2 text-xs text-faint-foreground">
        {entry.readAt ? (
          <span>
            Read from {entry.sourceName} {formatAge(entry.readAt, now)}
          </span>
        ) : null}
        {reading && entry.body.trim() !== '' ? (
          <span className="flex items-center gap-1.5">
            <Spinner /> reading again
          </span>
        ) : null}
        {reading ? null : (
          <Button size="sm" variant="ghost" onClick={() => readEntry({ params: { entry: entry.id }, body: {} })}>
            <RefreshCw />
            Read again
          </Button>
        )}
      </div>
    </div>
  );
}

interface EntryDetailProps {
  entry: InboxEntryView;
  newChildren: InboxEntryView[];
  onSelectChildren: () => void;
}

function EntryDetail({ entry, newChildren, onSelectChildren }: EntryDetailProps) {
  const team = useTeamRef();
  const accept = useTeamMutation('accept');
  const [asking, setAsking] = useState<{ withChildren: boolean } | null>(null);
  const send = (withChildren: boolean, sourceUpdate?: SourceUpdateAnswer) =>
    accept.mutate({ params: { entry: entry.id }, body: { workflow: chosen, withChildren, sourceUpdate } }, { onSuccess: () => setAsking(null) });
  const acceptWith = (withChildren: boolean) => {
    if (entry.startUpdate) {
      accept.reset();
      setAsking({ withChildren });
    } else send(withChildren);
  };
  const dismiss = useTeamMutation('dismiss');
  const restore = useTeamMutation('restoreInboxEntry');
  const { workflows, chosen, choose } = useWorkflowChoice(entry);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-8 py-6">
      <div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{entry.sourceName}</span>
          <span className="font-mono">{entry.issueKey ?? entry.externalId}</span>
          <Badge tone="outline">{entry.sourceStatus}</Badge>
          <a href={entry.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-accent hover:underline">
            Open in {entry.sourceName}
            <ExternalLink className="size-3" />
          </a>
        </div>
        <h1 className="mt-2 text-xl font-semibold">{entry.title}</h1>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {Object.entries(entry.properties).map(([name, value]) => (
            <Badge key={name} tone="neutral">
              <span className="text-faint-foreground">{name}</span> {formatValue(value)}
            </Badge>
          ))}
        </div>
      </div>

      {entry.state === 'new' ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-muted/40 p-4">
          <div>
            <Label>Workflow</Label>
            <Select
              value={chosen}
              onChange={choose}
              ariaLabel="Workflow"
              options={workflows.map((candidate) => ({ value: candidate.name, label: candidate.title }))}
            />
          </div>
          <Button variant="primary" disabled={accept.isPending || chosen === ''} onClick={() => acceptWith(false)}>
            Accept
          </Button>
          {newChildren.length > 0 ? (
            <Button disabled={accept.isPending || chosen === ''} onClick={() => acceptWith(true)}>
              Accept with its {newChildren.length} subtasks as one item
            </Button>
          ) : null}
          {newChildren.length > 0 ? <Button onClick={onSelectChildren}>Select the subtasks</Button> : null}
          <Button disabled={dismiss.isPending} onClick={() => dismiss.mutate({ params: { entry: entry.id }, body: {} })}>
            Dismiss
          </Button>
          <ErrorText error={(asking ? null : accept.error) ?? dismiss.error} />
          <SourceUpdateConfirm
            ask={
              asking && entry.startUpdate
                ? {
                    title: asking.withChildren ? `Accept with its ${newChildren.length} subtasks as one item` : 'Accept the issue',
                    subject: `${entry.issueKey ?? entry.externalId} ${entry.title}`,
                    question: sourceUpdateConfirmation(entry.startUpdate),
                    actionLabel: 'Accept',
                    updateTarget: entry.startUpdate.sourceName,
                  }
                : null
            }
            pending={accept.isPending}
            error={accept.error}
            onAnswer={(answer) => asking && send(asking.withChildren, answer)}
            onCancel={() => setAsking(null)}
          />
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3">
          {entry.state === 'accepted' && entry.itemKey ? (
            <>
              Accepted as{' '}
              <Link
                to="/$org/$team/items/$key"
                params={{ org: team.organization, team: team.team, key: entry.itemKey }}
                className="font-mono text-accent hover:underline"
              >
                {entry.itemKey}
              </Link>
              .
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span>Dismissed. The watch does not show it again.</span>
              <Button size="sm" disabled={restore.isPending} onClick={() => restore.mutate({ params: { entry: entry.id }, body: {} })}>
                <ArchiveRestore />
                Restore to the inbox
              </Button>
              <ErrorText error={restore.error} />
            </div>
          )}
        </div>
      )}

      {entry.sourceKind === 'manual' ? <Markdown text={entry.body} sourceUrl={entry.url} /> : <EntryDescription entry={entry} />}
      <SourceComments comments={entry.comments} issueUrl={entry.url} />
    </div>
  );
}

export function InboxPage() {
  const search = useSearch({ from: '/$org/$team/inbox' });
  const navigate = useNavigate({ from: '/$org/$team/inbox' });
  const [state, setState] = useState<InboxState>('new');
  const inbox = useInbox(state);
  const refresh = useTeamMutation('refreshInbox');
  const now = useNow(30_000);
  const openLanes = useOpenLanes();
  const listPanel = useResizablePanel({ id: 'inbox-list', label: 'inbox list', initial: 384, min: 280, max: 640, edge: 'right' });
  const allEntries = inbox.data?.entries ?? [];
  const inboxFilter = useInboxFilter(inbox.data?.hiddenStatuses ?? []);
  const filtered = filterEntries(allEntries, inboxFilter.filter);
  const entries = filtered.entries;
  const groups = laneGroups(entries, inbox.data?.lanes ?? []);
  const showStatus = lanesAreGroups(entries);
  const selected = allEntries.find((entry) => entry.id === search.entry) ?? groups[0]?.roots[0]?.entry;
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const checkedEntries = allEntries.filter((entry) => entry.state === 'new' && checked.has(entry.id));
  const newChildrenOf = (parent: InboxEntryView) =>
    allEntries.filter((entry) => entry.state === 'new' && entry.sourceName === parent.sourceName && entry.parentId === parent.externalId);
  const check = (ids: string[], on: boolean) =>
    setChecked((previous) => new Set(on ? [...previous, ...ids] : [...previous].filter((id) => !ids.includes(id))));

  return (
    <>
      <PageHeader title="Inbox">
        {inbox.data?.refreshedAt ? <span className="text-xs text-muted-foreground">Refreshed {formatAge(inbox.data.refreshedAt, now)}</span> : null}
        <Button size="sm" disabled={refresh.isPending} onClick={() => refresh.mutate({ body: {} })}>
          <RefreshCw className={cn(refresh.isPending && 'animate-spin')} />
          Refresh
        </Button>
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        <div style={{ width: listPanel.width }} className="flex shrink-0 flex-col border-r border-border">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
            <Segmented value={state} options={STATES} onChange={setState} />
            <FilterMenu
              filter={inboxFilter.filter}
              showOwner={allEntries.some((entry) => entry.owner !== null)}
              statuses={statusCounts(allEntries)}
              finishedParents={filtered.finishedParents.size}
              isDefault={inboxFilter.isDefault}
              onChange={inboxFilter.change}
              onReset={inboxFilter.reset}
            />
          </div>
          {checkedEntries.length > 0 ? <SelectionBar entries={checkedEntries} onClear={() => setChecked(new Set())} /> : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {groups.map((group) => {
              const open = openLanes.isOpen(group.id, group.openByDefault);
              return (
                <LaneSection key={group.id} group={group} open={open} onToggle={() => openLanes.toggle(group.id, !open)}>
                  <EntryTree
                    nodes={group.roots}
                    selectedId={selected?.id}
                    showStatus={showStatus}
                    now={now}
                    dimmed={filtered.dimmed}
                    finishedParents={filtered.finishedParents}
                    checked={checked}
                    onCheck={(entry, on) => check([entry.id], on)}
                    onSelect={(entry) => void navigate({ search: { entry: entry.id } })}
                  />
                </LaneSection>
              );
            })}
            {inbox.data && allEntries.length > 0 && entries.length === 0 ? (
              <EmptyState icon={<Inbox />} title="The filter hides every entry">
                Change the filter above, or reset it.
              </EmptyState>
            ) : null}
            {inbox.data && allEntries.length === 0 ? (
              <EmptyState icon={<Inbox />} title={state === 'new' ? 'Nothing new' : `No ${state} entry`}>
                The watches of the team fill the inbox.
              </EmptyState>
            ) : null}
          </div>
        </div>
        {listPanel.handle}
        <div {...RESIZE_FILL} className="min-w-0 flex-1 overflow-y-auto">
          {selected ? (
            <EntryDetail
              key={selected.id}
              entry={selected}
              newChildren={newChildrenOf(selected)}
              onSelectChildren={() =>
                check(
                  newChildrenOf(selected).map((child) => child.id),
                  true,
                )
              }
            />
          ) : null}
        </div>
      </div>
      <ErrorText error={refresh.error ?? inbox.error} />
    </>
  );
}
