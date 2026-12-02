import {
  Bot,
  CircleCheck,
  CircleSlash,
  CircleX,
  Gauge,
  GitPullRequest,
  Hand,
  Image,
  Inbox,
  Navigation,
  PenLine,
  Terminal,
  User,
  Video,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { RunOrigin, RunView } from '../../../../src/api/contract.ts';
import { ScoreBadge } from '../../components/score-badge.tsx';
import { ScoringNote } from '../../components/scoring-note.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { Tooltip } from '../../components/ui/tooltip.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge, formatCost, formatDuration, formatTokens } from '../../lib/format.ts';
import { failureBadge } from '../../lib/failure-text.ts';

const STATE_LABEL: Record<RunView['state'], string> = {
  running: 'Running',
  finished: 'Finished',
  failed: 'Failed',
  blocked: 'Waits for a person',
  cancelled: 'Cancelled',
};

export const ORIGIN: Record<RunOrigin, { label: string; icon: ReactNode }> = {
  inbox: { label: 'Inbox', icon: <Inbox /> },
  manual: { label: 'By hand', icon: <PenLine /> },
  trigger: { label: 'Trigger', icon: <Zap /> },
  person: { label: 'Person', icon: <User /> },
  steer: { label: 'Steered', icon: <Navigation /> },
  engine: { label: 'Devyard', icon: <Bot /> },
};

export function StateIcon({ run }: { run: RunView }) {
  const icon = {
    running: <Spinner />,
    finished:
      run.kind === 'gate' ? (
        <Terminal className="size-4 text-success" />
      ) : run.kind === 'score' ? (
        <Gauge className="size-4 text-violet" />
      ) : (
        <CircleCheck className="size-4 text-success" />
      ),
    failed: <CircleX className="size-4 text-danger" />,
    blocked: <Hand className="size-4 text-warning" />,
    cancelled: <CircleSlash className="size-4 text-faint-foreground" />,
  }[run.state];
  return (
    <Tooltip content={STATE_LABEL[run.state]}>
      <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
    </Tooltip>
  );
}

export function ArtifactChips({ run }: { run: RunView }) {
  const { images, videos, pullRequests } = run.artifacts;
  return (
    <>
      {images > 0 ? (
        <Badge tone="outline">
          <Image />
          {images}
        </Badge>
      ) : null}
      {videos > 0 ? (
        <Badge tone="outline">
          <Video />
          {videos}
        </Badge>
      ) : null}
      {pullRequests.map((pullRequest) => (
        <a key={pullRequest.url} href={pullRequest.url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
          <Badge tone="outline" className="hover:text-foreground">
            <GitPullRequest />
            {pullRequest.label}
          </Badge>
        </a>
      ))}
    </>
  );
}

export function agentLine(run: RunView): string {
  if (run.kind === 'gate') return 'gate commands';
  if (run.kind === 'score' && run.promptFile !== '') return [run.agent, run.model, run.promptFile].filter((part) => part !== '').join(' · ');
  return [run.agent, run.model].filter((part) => part !== '').join(' · ');
}

interface RunRowProps {
  run: RunView;
  now: number;
  selected: boolean;
  checked: boolean;
  onSelect: () => void;
  onCheck: () => void;
}

export function RunRow({ run, now, selected, checked, onSelect, onCheck }: RunRowProps) {
  const origin = ORIGIN[run.origin];
  const checkable = run.kind !== 'score' && run.scorable;
  return (
    <li
      ref={(element) => {
        if (selected && element) element.scrollIntoView({ block: 'nearest' });
      }}
      className={cn('flex items-stretch border-b border-border', selected && 'bg-accent-soft')}
    >
      <label className={cn('flex w-9 shrink-0 items-center justify-end', checkable && 'cursor-pointer')}>
        {checkable ? (
          <input
            type="checkbox"
            checked={checked}
            onChange={onCheck}
            aria-label={`Select ${run.itemKey} ${run.stepName} for scoring`}
            className="size-3.5 cursor-pointer accent-[var(--color-accent)]"
          />
        ) : null}
      </label>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pr-5 pl-3 text-left outline-none hover:bg-hover/50 focus-visible:bg-hover/50',
          selected && 'hover:bg-accent-soft',
        )}
      >
        <StateIcon run={run} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{run.title}</span>
            {run.kind === 'side' ? <Badge tone="violet">side step</Badge> : null}
            {run.kind === 'score' ? <Badge tone="violet">score · {run.scorerId}</Badge> : null}
            {run.state === 'failed' && run.failure ? <Badge tone="danger">{failureBadge(run.failure)}</Badge> : null}
          </div>
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
            <span className="font-mono">{run.itemKey}</span>
            <span className="font-mono">{run.stepName}</span>
            <span className="truncate">{run.phaseTitle}</span>
            {run.outcome !== '' ? <span className="truncate">→ {run.outcome}</span> : null}
          </div>
        </div>
        <div className="hidden shrink-0 items-center gap-1.5 @3xl:flex">
          <Tooltip content={`Started by ${run.startedBy}`}>
            <Badge tone="outline">
              {origin.icon}
              {run.origin === 'trigger' && run.startedBy !== '' ? run.startedBy : origin.label}
            </Badge>
          </Tooltip>
          <ArtifactChips run={run} />
        </div>
        {run.scoring ? <ScoringNote /> : null}
        <ScoreBadge score={run.score} title={run.kind === 'score' ? 'The score this run gave' : 'The average score of this run'} />
        <span className="hidden w-40 shrink-0 truncate text-right text-[11px] text-muted-foreground @5xl:block">{agentLine(run)}</span>
        <span className="hidden w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums @4xl:block">
          {run.tokens === null ? '-' : formatTokens(run.tokens)}
        </span>
        <span className="hidden w-14 shrink-0 text-right text-xs font-medium tabular-nums @2xl:block">
          {run.costUsd === null ? '-' : formatCost(run.costUsd)}
        </span>
        <span className="w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {run.state === 'running' ? formatDuration(now - Date.parse(run.startedAt)) : run.durationMs === null ? '-' : formatDuration(run.durationMs)}
        </span>
        <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">{formatAge(run.startedAt, now)}</span>
      </button>
    </li>
  );
}
