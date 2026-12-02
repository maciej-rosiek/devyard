import { Check, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, type LucideIcon } from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { PullRequestStatusView } from '@devyard/server/api/contract.ts';
import type { PullRequestStatus } from '@devyard/server/domain/pull-requests.ts';
import { cn } from '../lib/cn.ts';
import {
  fullPullRequestLabel,
  pullRequestChipLabeler,
  pullRequestStatusText,
  type PullRequestState,
  PULL_REQUEST_STATE_TITLES,
} from '../lib/pull-request-text.ts';
import { Tooltip } from './ui/tooltip.tsx';

const STATE_ICONS: Record<PullRequestState, LucideIcon> = {
  open: GitPullRequest,
  draft: GitPullRequestDraft,
  merged: GitMerge,
  closed: GitPullRequestClosed,
};

const STATE_COLORS: Record<PullRequestState, string> = {
  open: 'text-success',
  draft: 'text-muted-foreground',
  merged: 'text-violet',
  closed: 'text-danger',
};

const ATTENTION_DOTS: Record<PullRequestStatus, string | null> = {
  'checks-failed': 'bg-danger',
  'changes-requested': 'bg-warning',
  conflict: 'bg-danger',
  draft: null,
  'review-pending': null,
  approved: null,
  merged: null,
  closed: null,
};

const STATUS_TEXT_COLORS: Record<PullRequestStatus, string> = {
  'checks-failed': 'text-danger',
  'changes-requested': 'text-warning',
  conflict: 'text-danger',
  draft: 'text-muted-foreground',
  'review-pending': 'text-muted-foreground',
  approved: 'text-success',
  merged: 'text-muted-foreground',
  closed: 'text-muted-foreground',
};

const CHIPS_SHOWN = 3;

export function PullRequestStateIcon({ state, className }: { state: PullRequestState; className?: string }) {
  const Icon = STATE_ICONS[state];
  return <Icon aria-label={PULL_REQUEST_STATE_TITLES[state]} className={cn('shrink-0', STATE_COLORS[state], className)} />;
}

export function PullRequestStatusLine({ pullRequest, className }: { pullRequest: PullRequestStatusView; className?: string }) {
  return <span className={cn(STATUS_TEXT_COLORS[pullRequest.status], className)}>{pullRequestStatusText(pullRequest)}</span>;
}

function PullRequestTooltip({ pullRequest }: { pullRequest: PullRequestStatusView }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-medium">{pullRequest.title}</span>
      <span className="opacity-75">
        {fullPullRequestLabel(pullRequest)}, {pullRequestStatusText(pullRequest)}
      </span>
    </div>
  );
}

function openInNewTab(url: string, event: MouseEvent | KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
  window.open(url, '_blank', 'noopener,noreferrer');
}

function PullRequestChip({ pullRequest, label }: { pullRequest: PullRequestStatusView; label: string }) {
  const dot = ATTENTION_DOTS[pullRequest.status];
  return (
    <Tooltip content={<PullRequestTooltip pullRequest={pullRequest} />}>
      <span
        role="link"
        tabIndex={0}
        aria-label={`${fullPullRequestLabel(pullRequest)}: ${pullRequestStatusText(pullRequest)}`}
        onClick={(event) => openInNewTab(pullRequest.url, event)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') openInNewTab(pullRequest.url, event);
        }}
        className="relative inline-flex h-5 cursor-pointer items-center gap-1 rounded border border-border bg-surface px-1.5 font-mono text-[11px] text-muted-foreground hover:border-border-strong hover:text-foreground"
      >
        <PullRequestStateIcon state={pullRequest.state} className="size-3" />
        {label}
        {pullRequest.status === 'approved' ? <Check aria-hidden className="size-3 text-success" /> : null}
        {dot ? <span aria-hidden className={cn('absolute -top-1 -right-1 size-2 rounded-full ring-2 ring-surface', dot)} /> : null}
      </span>
    </Tooltip>
  );
}

export function PullRequestChips({ pullRequests, repositories }: { pullRequests: PullRequestStatusView[]; repositories: string[] }) {
  if (pullRequests.length === 0) return null;
  const labelOf = pullRequestChipLabeler(repositories, pullRequests);
  const hidden = pullRequests.slice(CHIPS_SHOWN);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {pullRequests.slice(0, CHIPS_SHOWN).map((pullRequest) => (
        <PullRequestChip key={pullRequest.url} pullRequest={pullRequest} label={labelOf(pullRequest)} />
      ))}
      {hidden.length > 0 ? (
        <Tooltip
          content={
            <div className="flex flex-col gap-0.5">
              {hidden.map((pullRequest) => (
                <span key={pullRequest.url}>
                  {fullPullRequestLabel(pullRequest)}: {pullRequestStatusText(pullRequest)}
                </span>
              ))}
            </div>
          }
        >
          <span className="inline-flex h-5 items-center px-0.5 text-[11px] text-muted-foreground tabular-nums">+{hidden.length}</span>
        </Tooltip>
      ) : null}
    </div>
  );
}
