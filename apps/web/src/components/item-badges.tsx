import { CircleAlert, CircleCheck, CircleHelp, CircleX, GitFork, MessageSquareWarning, Split, Zap } from 'lucide-react';
import type { ItemCard, SourceUpdateView } from '@devyard/server/api/contract.ts';
import type { DecisionCounts } from '@devyard/server/domain/work.ts';
import type { Lane } from '@devyard/server/domain/workflow.ts';
import { formatElapsed, plural } from '../lib/format.ts';
import { sourceUpdateQuestion } from '../lib/source-update-text.ts';
import { useNow } from '../lib/use-now.ts';
import { cn } from '../lib/cn.ts';
import { Badge, type BadgeTone } from './ui/badge.tsx';
import { Spinner } from './ui/spinner.tsx';
import { Tooltip } from './ui/tooltip.tsx';

export const LANE_TITLES: Record<Lane, string> = {
  ready: 'Ready',
  working: 'Working',
  waiting: 'Waiting for you',
  review: 'Review',
  done: 'Done',
};

const LANE_TONES: Record<Lane, BadgeTone> = {
  ready: 'neutral',
  working: 'accent',
  waiting: 'warning',
  review: 'violet',
  done: 'success',
};

const LANE_DOTS: Record<Lane, string> = {
  ready: 'bg-faint-foreground',
  working: 'bg-accent',
  waiting: 'bg-warning',
  review: 'bg-violet',
  done: 'bg-success',
};

export function LaneDot({ lane, className }: { lane: Lane; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-full', LANE_DOTS[lane], className)} />;
}

export function PhaseBadge({ lane, title }: { lane: Lane; title: string }) {
  return (
    <Badge tone={LANE_TONES[lane]}>
      <LaneDot lane={lane} className="size-1.5" />
      {title}
    </Badge>
  );
}

export function GateBadge({ gate }: { gate: ItemCard['gate'] }) {
  if (gate === 'none') return null;
  return gate === 'passed' ? (
    <Badge tone="success">
      <CircleCheck />
      Gate
    </Badge>
  ) : (
    <Badge tone="danger">
      <CircleX />
      Gate
    </Badge>
  );
}

export function ReviewPointsBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Tooltip content={`${plural(count, 'point', 'points')} to check before you approve`}>
      <Badge tone="warning">
        <MessageSquareWarning />
        {count}
      </Badge>
    </Tooltip>
  );
}

export function DecisionsBadge({ decisions }: { decisions: DecisionCounts }) {
  const total = decisions.open + decisions.answered + decisions.assumed;
  if (total === 0) return null;
  const text = `${decisions.open} open, ${decisions.answered} answered, ${decisions.assumed} assumed`;
  return (
    <Tooltip content={`Decision records: ${text}`}>
      <Badge tone={decisions.open > 0 ? 'warning' : 'outline'}>
        {decisions.open > 0 ? <CircleAlert /> : null}
        {decisions.open > 0 ? `${decisions.open} open` : `${total} decisions`}
      </Badge>
    </Tooltip>
  );
}

export function ElapsedSince({ startedAt, className }: { startedAt: string; className?: string }) {
  const now = useNow();
  return <span className={cn('tabular-nums', className)}>{formatElapsed(startedAt, now)}</span>;
}

export function ActiveStepLine({ step, className }: { step: { name: string; startedAt: string }; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-xs text-accent', className)}>
      <Spinner />
      <span className="truncate font-mono text-[11px]">{step.name}</span>
      <ElapsedSince startedAt={step.startedAt} />
    </span>
  );
}

export function TriggerBadge({ trigger }: { trigger: string | null }) {
  if (trigger === null) {
    return null;
  }
  return (
    <Tooltip content={`Started by the trigger ${trigger}`}>
      <Badge tone="outline">
        <Zap className="size-3" />
        {trigger}
      </Badge>
    </Tooltip>
  );
}

export function SourceUpdateBadge({ update }: { update: SourceUpdateView | null }) {
  if (update === null) {
    return null;
  }
  return (
    <Tooltip content={sourceUpdateQuestion(update)}>
      <Badge tone="accent">
        <CircleHelp />
        Update {update.sourceName}?
      </Badge>
    </Tooltip>
  );
}

export function SplitIntoBadge({ split }: { split: ItemCard['splitInto'] }) {
  if (split === null) {
    return null;
  }
  return (
    <Tooltip content={`Split into ${plural(split.total, 'item', 'items')}, ${split.finished} finished. It moves to done when all are finished.`}>
      <Badge tone={split.finished === split.total ? 'success' : 'neutral'}>
        <Split />
        Split {split.finished}/{split.total}
      </Badge>
    </Tooltip>
  );
}

export function SplitFromBadge({ parent }: { parent: string | null }) {
  if (parent === null) {
    return null;
  }
  return (
    <Tooltip content={`Split from ${parent}`}>
      <Badge tone="outline">
        <GitFork />
        From {parent}
      </Badge>
    </Tooltip>
  );
}
