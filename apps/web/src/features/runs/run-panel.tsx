import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, ExternalLink, FileText, SquareArrowOutUpRight, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { RunView, StepView } from '@devyard/server/api/contract.ts';
import { useItem, useTeamRef } from '../../api/queries.ts';
import { ScoringNote } from '../../components/scoring-note.tsx';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';
import { formatCost, formatDateTime, formatDuration, formatTokens } from '../../lib/format.ts';
import { FileViewer } from '../item/file-viewer.tsx';
import { StepScores } from '../item/step-scores.tsx';
import { StepSummary } from '../item/step-summary.tsx';
import { isScoring } from '../item/steps-tab.tsx';
import { ArtifactChips, ORIGIN, StateIcon, agentLine } from './run-row.tsx';
import { failureText } from '../../lib/failure-text.ts';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{children}</span>
    </>
  );
}

function StepFile({ itemKey, step, name, initiallyOpen }: { itemKey: string; step: StepView; name: string; initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <div className="rounded-md border border-border">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left hover:bg-hover/50"
      >
        {open ? <ChevronDown className="size-3.5 text-faint-foreground" /> : <ChevronRight className="size-3.5 text-faint-foreground" />}
        <FileText className="size-3.5 text-muted-foreground" />
        <span className="font-mono text-[12px]">{name}</span>
      </button>
      {open ? (
        <div className="flex h-[24rem] flex-col overflow-hidden border-t border-border">
          <FileViewer itemKey={itemKey} path={`steps/${step.name}/${name}`} />
        </div>
      ) : null}
    </div>
  );
}

function duration(run: RunView, now: number): string {
  if (run.state === 'running') return formatDuration(now - Date.parse(run.startedAt));
  return run.durationMs === null ? '-' : formatDuration(run.durationMs);
}

export function RunPanel({ run, now, onClose }: { run: RunView; now: number; onClose: () => void }) {
  const team = useTeamRef();
  const item = useItem(run.itemKey);
  const step = item.data?.steps.find((candidate) => candidate.id === run.stepId);
  const origin = ORIGIN[run.origin];
  const files = step?.files ?? [];

  return (
    <aside aria-label="Run details" className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border px-5 py-3">
        <div className="flex items-start gap-2">
          <StateIcon run={run} />
          <div className="min-w-0 flex-1">
            <div className="font-medium">{run.title}</div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="font-mono">{run.itemKey}</span>
              <span className="font-mono">{run.stepName}</span>
              <span>{run.phaseTitle}</span>
              {run.outcome !== '' ? <span>→ {run.outcome}</span> : null}
            </div>
          </div>
          <Button size="icon" variant="ghost" onClick={onClose} title="Close the run (Esc)" aria-label="Close the run">
            <X />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {step !== undefined && isScoring(step) ? <ScoringNote /> : null}
          {run.itemKey === '' ? null : (
            <Link
              to="/$org/$team/items/$key"
              params={{ org: team.organization, team: team.team, key: run.itemKey }}
              search={{ tab: 'steps', step: run.stepId }}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-hover"
            >
              <SquareArrowOutUpRight className="size-3.5" />
              Open in item
            </Link>
          )}
          {item.data?.source?.url ? (
            <a
              href={item.data.source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-hover"
            >
              <ExternalLink className="size-3.5" />
              {item.data.source.name}
            </a>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div className="flex flex-col gap-4">
          <ErrorText error={item.error} />
          <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            <Fact label="Origin">
              {[origin.label, run.startedBy].filter((part, index, parts) => part !== '' && parts.indexOf(part) === index).join(' · ')}
            </Fact>
            {run.steer ? (
              <Fact label="Steer">
                <span className="whitespace-pre-wrap">{`${run.steer.mode === 'now' ? 'Steer now' : 'Queued'}: ${run.steer.text}`}</span>
              </Fact>
            ) : null}
            <Fact label="Agent">{[agentLine(run), step?.effort ?? ''].filter((part) => part !== '').join(' · ') || '-'}</Fact>
            <Fact label="Started">{formatDateTime(run.startedAt)}</Fact>
            <Fact label="Ended">{run.endedAt === null ? '-' : formatDateTime(run.endedAt)}</Fact>
            <Fact label="Time">{duration(run, now)}</Fact>
            <Fact label="Tokens">{run.tokens === null ? '-' : formatTokens(run.tokens)}</Fact>
            <Fact label="Cost">{run.costUsd === null ? '-' : formatCost(run.costUsd)}</Fact>
            {run.failure ? <Fact label="Failure">{failureText(run.failure)}</Fact> : null}
          </div>
          {run.artifacts.images + run.artifacts.videos + run.artifacts.pullRequests.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <ArtifactChips run={run} />
            </div>
          ) : null}
          {step ? (
            <>
              <StepSummary step={step} />
              <StepScores scores={step.scores} promptFile={step.promptFile} />
              {files.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {files.map((name) => (
                    <StepFile key={name} itemKey={run.itemKey} step={step} name={name} initiallyOpen={name === 'message.md'} />
                  ))}
                </div>
              ) : null}
            </>
          ) : run.batchRuns > 0 ? (
            <p className="text-xs text-muted-foreground">
              One scorer run graded {run.batchRuns} runs. Each run shows its own score in the list, in its panel and on the Steps tab of its item.
            </p>
          ) : item.isPending ? (
            <p className="text-xs text-muted-foreground">Loading the step</p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
