import { ChevronRight } from 'lucide-react';
import type { InboxEntryView } from '@devyard/server/api/contract.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge } from '../../lib/format.ts';
import type { EntryNode } from './lane-groups.ts';
import { useOpenParents } from './open-lanes.ts';

interface EntryTreeProps {
  nodes: EntryNode[];
  selectedId: string | undefined;
  onSelect: (entry: InboxEntryView) => void;
  showStatus: boolean;
  now: number;
  dimmed: Set<string>;
  finishedParents: Set<string>;
  checked: Set<string>;
  onCheck: (entry: InboxEntryView, checked: boolean) => void;
}

function sourceAge(entry: InboxEntryView): string {
  return entry.sourceUpdatedAt ?? entry.seenAt;
}

function EntryRow({
  node,
  depth,
  open,
  onToggle,
  props,
}: {
  node: EntryNode;
  depth: number;
  open: boolean;
  onToggle: () => void;
  props: EntryTreeProps;
}) {
  const { entry } = node;
  return (
    <div
      className={cn(
        'flex border-b border-border hover:bg-hover/60',
        entry.id === props.selectedId && 'bg-hover',
        props.dimmed.has(entry.id) && 'opacity-55',
      )}
      title={props.dimmed.has(entry.id) ? 'The filter hides this entry. It shows because a subtask of it passes the filter' : undefined}
      style={{ paddingLeft: depth * 16 }}
    >
      {node.children.length > 0 ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={open ? 'Hide the subtasks' : 'Show the subtasks'}
          className="flex w-6 shrink-0 cursor-pointer items-start justify-center pt-3 text-muted-foreground"
        >
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        </button>
      ) : (
        <span className="w-6 shrink-0" />
      )}
      {entry.state === 'new' ? (
        <label className="flex w-5 shrink-0 cursor-pointer items-start pt-2.5">
          <input
            type="checkbox"
            aria-label={`Select ${entry.issueKey ?? entry.externalId}`}
            checked={props.checked.has(entry.id)}
            onChange={(event) => props.onCheck(entry, event.target.checked)}
            className="size-3.5 cursor-pointer accent-[var(--color-accent)]"
          />
        </label>
      ) : null}
      <button type="button" onClick={() => props.onSelect(entry)} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 py-2.5 pr-4 text-left">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="font-mono">{entry.issueKey ?? entry.externalId}</span>
          {props.showStatus && entry.sourceStatus !== '' ? <Badge tone="outline">{entry.sourceStatus}</Badge> : null}
          {node.children.length > 0 ? <Badge tone="neutral">{node.children.length}</Badge> : null}
          {props.finishedParents.has(entry.id) ? <span className="text-faint-foreground">Subtasks are items</span> : null}
          <span className="ml-auto" title={`Updated in ${entry.sourceName}`}>
            {formatAge(sourceAge(entry), props.now)}
          </span>
        </div>
        <div className="line-clamp-2 font-medium">{entry.title}</div>
      </button>
    </div>
  );
}

function EntryBranch({ node, depth, props }: { node: EntryNode; depth: number; props: EntryTreeProps }) {
  const openParents = useOpenParents();
  const open = openParents.isOpen(node.entry.id, false);
  return (
    <>
      <EntryRow node={node} depth={depth} open={open} onToggle={() => openParents.toggle(node.entry.id, !open)} props={props} />
      {open ? node.children.map((child) => <EntryBranch key={child.entry.id} node={child} depth={depth + 1} props={props} />) : null}
    </>
  );
}

export function EntryTree(props: EntryTreeProps) {
  return (
    <>
      {props.nodes.map((node) => (
        <EntryBranch key={node.entry.id} node={node} depth={0} props={props} />
      ))}
    </>
  );
}
