import { Link } from '@tanstack/react-router';
import type { ItemCard } from '../../../../src/api/contract.ts';
import {
  ActiveStepLine,
  DecisionsBadge,
  GateBadge,
  PhaseBadge,
  ReviewPointsBadge,
  SourceUpdateBadge,
  SplitFromBadge,
  SplitIntoBadge,
  TriggerBadge,
} from '../../components/item-badges.tsx';
import { PullRequestChips } from '../../components/pull-requests.tsx';
import { useTeamRef } from '../../api/queries.ts';
import { cn } from '../../lib/cn.ts';
import { formatCost } from '../../lib/format.ts';

interface BoardCardProps {
  card: ItemCard;
  showPhase: boolean;
  checked: boolean;
  selecting: boolean;
  onCheck: (checked: boolean) => void;
}

export function BoardCard({ card, showPhase, checked, selecting, onCheck }: BoardCardProps) {
  const team = useTeamRef();
  return (
    <div className="group relative">
      <Link
        to="/$org/$team/items/$key"
        params={{ org: team.organization, team: team.team, key: card.key }}
        className={cn(
          'block rounded-lg border bg-surface p-3 shadow-xs transition-colors focus-visible:border-accent',
          checked ? 'border-accent ring-1 ring-accent/40' : 'border-border hover:border-border-strong',
        )}
      >
        <div className={cn('flex items-center justify-between gap-2', selecting ? 'pr-6' : '')}>
          <span className="font-mono text-[11px] text-muted-foreground">{card.key}</span>
          {card.costUsd > 0 ? (
            <span
              className={cn('text-[11px] tabular-nums text-faint-foreground', selecting ? '' : 'group-focus-within:opacity-0 group-hover:opacity-0')}
            >
              {formatCost(card.costUsd)}
            </span>
          ) : null}
        </div>
        <div className="mt-1 line-clamp-2 text-[13px] leading-snug font-medium">{card.title}</div>
        {card.activeStep ? <ActiveStepLine step={card.activeStep} className="mt-2 flex" /> : null}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {showPhase ? <PhaseBadge lane={card.lane} title={card.phaseTitle} /> : null}
          <ReviewPointsBadge count={card.reviewPoints} />
          <DecisionsBadge decisions={card.decisions} />
          <GateBadge gate={card.gate} />
          <TriggerBadge trigger={card.trigger} />
          <SourceUpdateBadge update={card.sourceUpdate} />
          <SplitIntoBadge split={card.splitInto} />
          <SplitFromBadge parent={card.splitFrom} />
        </div>
        {card.pullRequests.length > 0 ? (
          <div className="mt-2">
            <PullRequestChips pullRequests={card.pullRequests} repositories={card.repositories} />
          </div>
        ) : null}
        {card.repositories.length > 0 ? <div className="mt-2 truncate text-[11px] text-faint-foreground">{card.repositories.join(', ')}</div> : null}
      </Link>
      <label
        className={cn(
          'absolute top-2 right-2 flex size-5 cursor-pointer items-center justify-center rounded transition-opacity',
          selecting || checked ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
        )}
      >
        <input
          type="checkbox"
          aria-label={`Select ${card.key}`}
          checked={checked}
          onChange={(event) => onCheck(event.target.checked)}
          className="size-3.5 cursor-pointer accent-[var(--color-accent)]"
        />
      </label>
    </div>
  );
}
