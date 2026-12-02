import { ChevronDown, ChevronRight, CircleCheck, CircleX, FileText, Terminal } from 'lucide-react';
import { useState } from 'react';
import type { ItemDetail, StepView } from '@devyard/server/api/contract.ts';
import { ElapsedSince } from '../../components/item-badges.tsx';
import { ScoreBadge } from '../../components/score-badge.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { EmptyState } from '../../components/ui/field.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { cn } from '../../lib/cn.ts';
import { formatCost, formatDateTime, formatDuration, formatTokens } from '../../lib/format.ts';
import { stepDurationMs } from '../../lib/step-usage.ts';
import { FileViewer } from './file-viewer.tsx';
import { StepScores } from './step-scores.tsx';
import { StepSummary } from './step-summary.tsx';
import { ScoringNote } from '../../components/scoring-note.tsx';

function newestScoreOf(step: StepView): number | null {
  return step.scores.findLast((score) => score.state === 'finished' && score.score !== null)?.score ?? null;
}

export function isScoring(step: StepView): boolean {
  return step.scores.some((score) => score.state === 'queued' || score.state === 'running');
}

function StepState({ step }: { step: StepView }) {
  if (step.state === 'running') return <Spinner />;
  if (step.state === 'failed' || step.state === 'cancelled') return <CircleX className="size-4 text-danger" />;
  return step.kind === 'command' ? <Terminal className="size-4 text-muted-foreground" /> : <CircleCheck className="size-4 text-success" />;
}

function StepTime({ step }: { step: StepView }) {
  return (
    <span className="w-14 text-right text-xs text-muted-foreground tabular-nums">
      {step.state === 'running' ? <ElapsedSince startedAt={step.startedAt} /> : formatDuration(stepDurationMs(step, Date.now()))}
    </span>
  );
}

function StepDetails({ itemKey, step }: { itemKey: string; step: StepView }) {
  const [file, setFile] = useState<string | null>(null);
  const path = file === null ? '' : `steps/${step.name}/${file}`;
  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
      <StepSummary step={step} />
      <StepScores scores={step.scores} promptFile={step.promptFile} />
      {step.gate.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {step.gate.map((check) => (
            <button key={check.name} type="button" onClick={() => setFile(check.log)} className="cursor-pointer">
              <Badge tone={check.passed ? 'success' : 'danger'}>
                {check.passed ? <CircleCheck /> : <CircleX />}
                {check.name}
              </Badge>
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <span className="text-muted-foreground">Started</span>
        <span>{formatDateTime(step.startedAt)}</span>
        {step.usage.models.length > 0 ? (
          <>
            <span className="text-muted-foreground">Models</span>
            <span>
              {step.usage.models
                .map(
                  (model) =>
                    `${model.model} ${formatCost(model.costUsd)} (${formatTokens(model.inputTokens)} in, ${formatTokens(model.outputTokens)} out)`,
                )
                .join(' · ')}
            </span>
          </>
        ) : null}
        {step.usage.cacheReadTokens > 0 ? (
          <>
            <span className="text-muted-foreground">Cache</span>
            <span>
              {formatTokens(step.usage.cacheReadTokens)} read, {formatTokens(step.usage.cacheWriteTokens)} written
            </span>
          </>
        ) : null}
      </div>
      {step.files.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {step.files.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setFile(file === name ? null : name)}
              className={cn(
                'inline-flex h-6 cursor-pointer items-center gap-1 rounded border border-border px-2 font-mono text-[11px] hover:bg-hover',
                file === name && 'border-accent text-accent',
              )}
            >
              <FileText className="size-3" />
              {name}
            </button>
          ))}
        </div>
      ) : null}
      {path !== '' ? (
        <div className="flex h-[28rem] flex-col overflow-hidden rounded-md border border-border">
          <FileViewer itemKey={itemKey} path={path} />
        </div>
      ) : null}
    </div>
  );
}

function StepRow({ itemKey, step, initiallyOpen, focused }: { itemKey: string; step: StepView; initiallyOpen: boolean; focused: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <div
      ref={(element) => {
        if (focused && element) element.scrollIntoView({ block: 'nearest' });
      }}
      className={cn('rounded-lg border border-border bg-surface', focused && 'border-accent')}
    >
      <div className="flex items-center hover:bg-hover/50">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-2.5 text-left">
          {open ? <ChevronDown className="size-3.5 text-faint-foreground" /> : <ChevronRight className="size-3.5 text-faint-foreground" />}
          <StepState step={step} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[12px] font-medium">{step.name}</span>
              {step.outcome ? <Badge tone={step.state === 'failed' ? 'danger' : 'outline'}>{step.outcome}</Badge> : null}
              {step.round > 1 ? <span className="text-[11px] text-muted-foreground">round {step.round}</span> : null}
              <ScoreBadge score={newestScoreOf(step)} title="The newest score of this run" />
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {step.kind === 'agent' ? [step.agent, step.model, step.effort].filter((part) => part !== '').join(' · ') : 'gate commands'}
            </div>
          </div>
          <StepTime step={step} />
        </button>
        <div className="flex w-24 shrink-0 justify-end pr-4">{isScoring(step) ? <ScoringNote /> : null}</div>
      </div>
      {open ? <StepDetails itemKey={itemKey} step={step} /> : null}
    </div>
  );
}

export function StepsTab({ item, focusStep }: { item: ItemDetail; focusStep?: string }) {
  const focused = item.steps.some((step) => step.id === focusStep) ? focusStep : undefined;
  if (item.steps.length === 0) return <EmptyState title="No step yet">Devyard takes the item when a slot is free.</EmptyState>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-4 px-4 text-[11px] font-medium text-faint-foreground">
        <span className="w-14 text-right">Time</span>
        <span className="w-24" />
      </div>
      {[...item.steps].reverse().map((step, index) => (
        <StepRow
          key={step.id}
          itemKey={item.key}
          step={step}
          initiallyOpen={focused === undefined ? index === 0 : step.id === focused}
          focused={step.id === focused}
        />
      ))}
    </div>
  );
}
