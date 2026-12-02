import { GitPullRequest, Layers } from 'lucide-react';
import type { ReviewScopeView } from '../../../../src/api/contract.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';
import { cn } from '../../lib/cn.ts';
import { plural } from '../../lib/format.ts';
import { OutdatedMark } from './guide-notice.tsx';

export function ReviewPicker({ scopes, selected, onSelect }: { scopes: ReviewScopeView[]; selected: string; onSelect: (scope: string) => void }) {
  if (scopes.length < 2) return null;
  return (
    <div role="radiogroup" aria-label="Review" className="mb-2 flex flex-col gap-0.5">
      {scopes.map((scope) => (
        <button
          key={scope.id}
          type="button"
          role="radio"
          aria-checked={scope.id === selected}
          title={scope.title || scope.label}
          onClick={() => onSelect(scope.id)}
          className={cn(
            'flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-left text-[12px] hover:bg-hover',
            scope.id === selected && 'bg-hover font-medium',
          )}
        >
          {scope.kind === 'pull-request' ? (
            <GitPullRequest className={cn('size-3.5 shrink-0', scope.draft ? 'text-faint-foreground' : 'text-success')} />
          ) : (
            <Layers className="size-3.5 shrink-0 text-faint-foreground" />
          )}
          <span className="shrink-0">{scope.label}</span>
          {scope.guide.outdated || scope.sync?.state === 'behind' || scope.sync?.state === 'diverged' ? <OutdatedMark /> : null}
          <span className="min-w-0 flex-1 truncate font-normal text-muted-foreground">{scope.title}</span>
          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{scope.files}</span>
        </button>
      ))}
    </div>
  );
}

function commits(count: number): string {
  return plural(count, 'commit', 'commits');
}

export function SyncNotice({ itemKey, scope, className }: { itemKey: string; scope: ReviewScopeView; className?: string }) {
  const sync = useTeamMutation('syncWorktree');
  const state = scope.sync;
  if (!state) return null;
  const box = 'flex flex-col gap-1.5 rounded-md px-2.5 py-2 text-[12px]';
  if (state.state === 'behind') {
    return (
      <div className={cn(box, 'border border-warning/40 bg-warning-soft', className)}>
        <span>
          {scope.label} has {commits(state.behind)} that the worktree does not have, so this review does not show them.
        </span>
        {state.uncommitted ? <span className="text-muted-foreground">Commit or discard the uncommitted changes of the worktree first.</span> : null}
        <Button
          size="sm"
          variant="primary"
          className="self-start"
          disabled={sync.isPending || state.uncommitted}
          onClick={() => sync.mutate({ params: { key: itemKey }, body: { scope: scope.id } })}
        >
          Sync the worktree
        </Button>
        <ErrorText error={sync.error} />
      </div>
    );
  }
  if (state.state === 'diverged') {
    return (
      <div className={cn(box, 'border border-danger/40 bg-danger-soft', className)}>
        The worktree and {scope.label} diverged: {commits(state.ahead)} only in the worktree, {commits(state.behind)} only in the pull request. An
        agent step or a person must merge them.
      </div>
    );
  }
  const notes = [
    state.state === 'ahead' ? `${commits(state.ahead)} of the worktree are not pushed to ${scope.label} yet.` : '',
    state.state === 'missing' ? `Devyard could not fetch the head commit of ${scope.label}.` : '',
    state.uncommitted ? 'The review includes uncommitted changes of the worktree.' : '',
  ].filter((note) => note !== '');
  if (notes.length === 0) return null;
  return <div className={cn(box, 'bg-muted/50 text-muted-foreground', className)}>{notes.join(' ')}</div>;
}
