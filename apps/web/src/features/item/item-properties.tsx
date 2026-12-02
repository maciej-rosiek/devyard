import { useResizablePanel } from '../../components/layout/resizable.tsx';
import { Archive, ArchiveRestore, Check, Copy, ExternalLink, GitBranch, GitPullRequest } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ItemDetail } from '@devyard/server/api/contract.ts';
import type { ArchiveKind, SourceUpdateAnswer } from '@devyard/server/domain/work.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { PhaseBadge } from '../../components/item-badges.tsx';
import { PullRequestList } from './pull-request-list.tsx';
import { SplitAction } from './split-action.tsx';
import { TakenOverPullRequests } from './taken-over-pull-requests.tsx';
import { SourceUpdateAnswerButtons, SourceUpdateNote } from '../../components/source-update-confirm.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { Composer } from '../../components/composer/composer.tsx';
import { useAttachments } from '../../components/composer/use-attachments.ts';
import { ErrorText, Label } from '../../components/ui/field.tsx';
import { formatAge, formatCost, formatDuration, formatTokens, totalTokens } from '../../lib/format.ts';
import { sourceUpdateConfirmation } from '../../lib/source-update-text.ts';
import { failuresOf, hasReportedUsage, itemDurationMs } from '../../lib/step-usage.ts';
import { useNow } from '../../lib/use-now.ts';

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_1fr] items-start gap-2 py-1.5">
      <span className="pt-px text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0 text-[13px]">{children}</div>
    </div>
  );
}

export function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title="Copy"
      className="group inline-flex max-w-full cursor-pointer items-center gap-1 text-left font-mono text-[12px] hover:text-accent"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <span className="truncate">{text}</span>
      {copied ? <Check className="size-3 shrink-0 text-success" /> : <Copy className="size-3 shrink-0 opacity-0 group-hover:opacity-60" />}
    </button>
  );
}

const ARCHIVE_TEXT: Record<ArchiveKind, { title: string; description: string; button: string }> = {
  settled: {
    title: 'Settle the item',
    description:
      'Done or merged; nothing more to do. The runs and the decisions stay; the worktree goes after a few days if it holds no unsaved work.',
    button: 'Settle',
  },
  dropped: {
    title: 'Drop the item',
    description: 'It will not happen. The runs and the decisions stay; the worktree goes after a few days if it holds no unsaved work.',
    button: 'Drop',
  },
};

function KeptWorktree({ item }: { item: ItemDetail }) {
  const remove = useTeamMutation('removeWorktree');
  const [asking, setAsking] = useState(false);
  return (
    <div className="mt-1 rounded-md border border-border bg-muted/40 p-2 text-[12px]">
      <p className="text-muted-foreground">Devyard kept the worktree: {item.worktreeKeptBecause}.</p>
      <Button size="sm" variant="danger" className="mt-2" onClick={() => setAsking(true)}>
        Remove worktree
      </Button>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title="Remove the worktree"
        description="This deletes the worktree with its uncommitted changes. The branch, the runs and the decisions stay."
        footer={
          <>
            <Button onClick={() => setAsking(false)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ params: { key: item.key }, body: {} }, { onSuccess: () => setAsking(false) })}
            >
              Remove
            </Button>
          </>
        }
      >
        <ErrorText error={remove.error} />
      </Dialog>
    </div>
  );
}

function ArchiveControls({ item }: { item: ItemDetail }) {
  const archive = useTeamMutation('archive');
  const restore = useTeamMutation('restore');
  const [kind, setKind] = useState<ArchiveKind | null>(null);
  const [note, setNote] = useState('');
  const files = useAttachments(item.key);

  if (item.archived) {
    return (
      <Button className="w-full" disabled={restore.isPending} onClick={() => restore.mutate({ params: { key: item.key }, body: {} })}>
        <ArchiveRestore />
        Restore to {item.archived.phase}
      </Button>
    );
  }
  const text = kind ? ARCHIVE_TEXT[kind] : null;
  const preview = kind ? item.sourceUpdatePreviews[kind] : null;
  const send = (archiveKind: ArchiveKind, sourceUpdate?: SourceUpdateAnswer) =>
    archive.mutate(
      { params: { key: item.key }, body: { kind: archiveKind, note, attachments: files.ids, sourceUpdate } },
      {
        onSuccess: () => {
          setKind(null);
          files.clear();
        },
      },
    );
  return (
    <>
      <div className="grid auto-cols-fr grid-flow-col gap-2">
        <SplitAction item={item} />
        <Button size="sm" onClick={() => setKind('settled')}>
          <Archive />
          Settle
        </Button>
        <Button size="sm" variant="danger" onClick={() => setKind('dropped')}>
          Drop
        </Button>
      </div>
      <Dialog
        open={kind !== null}
        onOpenChange={(open) => setKind(open ? kind : null)}
        title={text?.title ?? ''}
        description={text?.description}
        footer={
          <>
            <Button className={preview ? 'mr-auto' : undefined} variant={preview ? 'ghost' : 'secondary'} onClick={() => setKind(null)}>
              Cancel
            </Button>
            {kind && text && preview ? (
              <SourceUpdateAnswerButtons
                actionLabel={text.button}
                updateTarget={preview.sourceName}
                disabled={archive.isPending || files.uploading}
                danger={kind === 'dropped'}
                onAnswer={(answer) => send(kind, answer)}
              />
            ) : (
              <Button
                variant={kind === 'dropped' ? 'danger' : 'primary'}
                disabled={archive.isPending || files.uploading}
                onClick={() => kind && send(kind)}
              >
                {text?.button}
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {preview ? <SourceUpdateNote question={sourceUpdateConfirmation(preview)} /> : null}
          <div>
            <Label hint="Optional">Note</Label>
            <Composer value={note} onChange={setNote} attachments={files} placeholder="For example: merged as acme-web#412" />
          </div>
        </div>
        <ErrorText error={archive.error} />
      </Dialog>
    </>
  );
}

export function ItemProperties({ item }: { item: ItemDetail }) {
  const now = useNow(30_000);
  const failures = failuresOf(item.steps);
  const tokens = totalTokens(item.usage);
  const agentSteps = item.steps.filter((step) => step.kind === 'agent');
  const costKnown = agentSteps.length === 0 || agentSteps.some((step) => hasReportedUsage(step.usage));
  const { width, handle } = useResizablePanel({ id: 'item-properties', label: 'properties', initial: 320, min: 240, max: 560, edge: 'left' });
  return (
    <>
      <div className="contents max-md:hidden">{handle}</div>
      <aside
        style={{ width }}
        className="flex shrink-0 flex-col gap-5 overflow-y-auto border-l border-border px-5 py-5 max-md:w-full! max-md:overflow-visible max-md:border-t max-md:border-l-0 max-md:px-4"
      >
        <section>
          <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Properties</h3>
          <Property label="Workflow">{item.workflow.title}</Property>
          <Property label="Phase">
            <PhaseBadge lane={item.phase.lane} title={item.phase.title} />
          </Property>
          <Property label="Repositories">
            {item.repositories.length > 0 ? item.repositories.join(', ') : <span className="text-muted-foreground">None named yet</span>}
          </Property>
          <Property label="Branch">{item.branch ? <CopyText text={item.branch} /> : '-'}</Property>
          {item.worktreeDir ? (
            <Property label="Worktree">
              <CopyText text={item.worktreeDir} />
              {item.archived && item.worktreeKeptBecause ? <KeptWorktree item={item} /> : null}
            </Property>
          ) : item.archived ? (
            <Property label="Worktree">
              <span className="text-muted-foreground">Removed. Restoring the item makes it again.</span>
            </Property>
          ) : null}
          <Property label="Decisions">
            {item.decisions.open} open, {item.decisions.answered} answered, {item.decisions.assumed} assumed
          </Property>
          <Property label="Updated">{formatAge(item.updatedAt, now)}</Property>
        </section>

        <PullRequestList pullRequests={item.pullRequests} />

        {item.trigger !== null ? (
          <section>
            <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Source</h3>
            <Property label="Trigger">{item.trigger}</Property>
          </section>
        ) : null}

        {item.source ? (
          <section>
            <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Source</h3>
            <Property label={item.source.name}>
              <a href={item.source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                {item.source.externalId}
                <ExternalLink className="size-3" />
              </a>
            </Property>
            <Property label="Status">{item.source.status || '-'}</Property>
            {item.coveredIssues.length > 0 ? (
              <div className="mt-2">
                <div className="mb-1 text-xs text-muted-foreground">Covers {item.coveredIssues.length} subtasks</div>
                <ul className="flex flex-col gap-0.5">
                  {item.coveredIssues.map((issue) => (
                    <li key={issue.externalId} className="truncate">
                      {issue.url ? (
                        <a href={issue.url} target="_blank" rel="noreferrer" className="text-accent hover:underline" title={issue.title}>
                          {issue.title}
                        </a>
                      ) : (
                        issue.title
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <TakenOverPullRequests pullRequests={item.takenOver} />
          </section>
        ) : null}

        {item.links.length > 0 ? (
          <section>
            <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Links</h3>
            <div className="flex flex-col gap-1">
              {item.links.map((link) => {
                const url = link.pullRequestUrl || link.branchUrl;
                return url ? (
                  <a
                    key={link.repository}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
                  >
                    {link.pullRequestUrl ? (
                      <GitPullRequest className="size-3.5 text-success" />
                    ) : (
                      <GitBranch className="size-3.5 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{link.repository}</span>
                    <span className="text-xs text-muted-foreground">{link.pullRequestLabel || 'branch'}</span>
                  </a>
                ) : (
                  <div key={link.repository} className="px-1.5 py-1 text-xs text-muted-foreground">
                    {link.repository}: only in the worktree
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section>
          <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Usage</h3>
          <Property label="Cost">
            <span className="font-semibold">{costKnown ? formatCost(item.usage.costUsd) : '-'}</span>
            {costKnown && item.usage.unreportedSteps > 0 ? (
              <span className="text-xs text-muted-foreground"> ({item.usage.unreportedSteps} without a report)</span>
            ) : null}
          </Property>
          <Property label="Tokens">
            {formatTokens(tokens)}
            <span className="text-xs text-muted-foreground">
              {' '}
              ({formatTokens(item.usage.inputTokens)} in, {formatTokens(item.usage.outputTokens)} out, {formatTokens(item.usage.cacheReadTokens)}{' '}
              cache)
            </span>
          </Property>
          <Property label="Run time">{formatDuration(itemDurationMs(item.steps, now))}</Property>
          <Property label="Steps">
            {item.usage.steps}
            {failures.open > 0 ? <span className="text-danger"> ({failures.open} failed)</span> : null}
            {failures.passedLater > 0 ? (
              <span className="text-xs text-muted-foreground"> ({failures.passedLater} failed, passed on a later run)</span>
            ) : null}
          </Property>
        </section>

        <section className="mt-auto">
          <ArchiveControls item={item} />
        </section>
      </aside>
    </>
  );
}
