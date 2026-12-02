import { Link } from '@tanstack/react-router';
import { Check, GitPullRequest, X } from 'lucide-react';
import { useState } from 'react';
import type { ProposalView, PromptsResponse } from '@devyard/server/api/prompt-contract.ts';
import { useTeamMutation, useTeamRef } from '../../api/queries.ts';
import { ScoreBadge } from '../../components/score-badge.tsx';
import { DiffText } from '../../components/text-viewer/diff-text.tsx';
import { TextViewer } from '../../components/text-viewer/text-viewer.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import type { BadgeTone } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText, TextInput } from '../../components/ui/field.tsx';
import { formatAge } from '../../lib/format.ts';

const LARGE_GROWTH = 0.2;

const STATE_TONE: Record<ProposalView['state'], BadgeTone> = {
  open: 'violet',
  applied: 'success',
  rejected: 'outline',
  superseded: 'outline',
  failed: 'danger',
};

function WordChange({ words }: { words: ProposalView['words'] }) {
  const change = words.after - words.before;
  const share = words.before === 0 ? 0 : change / words.before;
  const label = `${change >= 0 ? '+' : ''}${change} words (${share >= 0 ? '+' : ''}${Math.round(share * 100)}%)`;
  if (share > LARGE_GROWTH) {
    return (
      <span
        className="text-xs text-warning"
        title="The prompt grows by more than a fifth. Check that each added line fixes a pattern, and that no line could go."
      >
        {label}
      </span>
    );
  }
  return <span className="text-xs text-muted-foreground">{label}</span>;
}

function Evidence({ proposal }: { proposal: ProposalView }) {
  const team = useTeamRef();
  if (proposal.evidence.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-muted-foreground">Runs behind it</span>
      {proposal.evidence.map((run) => (
        <Link
          key={run.stepId}
          to="/$org/$team/items/$key"
          params={{ org: team.organization, team: team.team, key: run.itemKey }}
          search={{ tab: 'steps', step: run.stepId }}
          className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 font-mono text-[11px] hover:bg-hover"
        >
          {run.itemKey} {run.stepName}
          <ScoreBadge score={run.score} />
        </Link>
      ))}
    </div>
  );
}

function Decision({ proposal, apply }: { proposal: ProposalView; apply: PromptsResponse['tuning']['apply'] }) {
  const applying = useTeamMutation('applyProposal');
  const rejecting = useTeamMutation('rejectProposal');
  const [note, setNote] = useState('');
  if (proposal.state !== 'open') {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {proposal.note}
        {proposal.pullRequestUrl !== '' ? (
          <a href={proposal.pullRequestUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
            <GitPullRequest className="size-3.5" />
            {proposal.pullRequestUrl.split('/').slice(-2).join(' #').replace('pull #', '#')}
          </a>
        ) : null}
      </div>
    );
  }
  const params = { proposal: proposal.id };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" disabled={applying.isPending} onClick={() => applying.mutate({ params, body: {} })}>
          <Check />
          {apply === 'pull-request' ? 'Open a draft pull request' : 'Write the prompt'}
        </Button>
        <TextInput value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why not (optional)" className="h-7 w-64 text-xs" />
        <Button size="sm" variant="danger" disabled={rejecting.isPending} onClick={() => rejecting.mutate({ params, body: { note } })}>
          <X />
          Reject
        </Button>
      </div>
      <ErrorText error={applying.error ?? rejecting.error} />
      {proposal.note !== '' ? <div className="text-xs text-danger">{proposal.note}</div> : null}
    </div>
  );
}

export function ProposalPanel({ proposal, apply, now }: { proposal: ProposalView; apply: PromptsResponse['tuning']['apply']; now: number }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2">
        <Badge tone={STATE_TONE[proposal.state]}>{proposal.state}</Badge>
        <span className="font-mono text-[12px]">{proposal.promptFile}</span>
        <span className="text-xs text-muted-foreground">proposed {formatAge(proposal.createdAt, now)}</span>
        <WordChange words={proposal.words} />
      </div>
      <p>{proposal.rationale}</p>
      {proposal.expectedEffect !== '' ? <p className="text-xs text-muted-foreground">Expected effect: {proposal.expectedEffect}</p> : null}
      <Evidence proposal={proposal} />
      <div className="flex h-[26rem] flex-col overflow-hidden rounded-md border border-border">
        <TextViewer
          title={`${proposal.promptFile} (proposed change)`}
          text={proposal.diff}
          fileName={`${proposal.promptFile}.diff`}
          kind="diff"
          wrapByDefault
          body={(wrap) => <DiffText text={proposal.diff} wrap={wrap} />}
        />
      </div>
      <Decision proposal={proposal} apply={apply} />
    </section>
  );
}
