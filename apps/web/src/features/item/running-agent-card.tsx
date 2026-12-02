import type { ItemDetail, StepView } from '@devyard/server/api/contract.ts';
import { useLive } from '../../api/queries.ts';
import { ElapsedSince } from '../../components/item-badges.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { plural } from '../../lib/format.ts';
import { ThreadComposer } from './thread-composer.tsx';

const NEWEST_ACTIVITY_LINES = 3;

export function runningAgentStep(item: ItemDetail): StepView | null {
  if (item.archived || !item.agentRunning) return null;
  return item.steps.find((step) => step.state === 'running' && step.kind === 'agent') ?? null;
}

function agentLine(step: StepView): string {
  return [step.agent, step.model, step.effort].filter((part) => part !== '').join(' · ');
}

export function RunningAgentCard({ item, step }: { item: ItemDetail; step: StepView }) {
  const live = useLive(item.key, true);
  const newestActivity = (live.data?.activity ?? []).slice(-NEWEST_ACTIVITY_LINES);
  const queuedSteers = item.messages.filter((message) => message.steer?.state === 'queued').length;
  return (
    <section className="rounded-lg border border-accent/40 bg-surface" aria-label="The running agent">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-border px-4 py-3">
        <Spinner className="self-center" />
        <span className="font-semibold">The agent works on {item.phase.title}</span>
        <ElapsedSince startedAt={step.startedAt} className="text-muted-foreground" />
        <span className="font-mono text-[11px] text-muted-foreground">{step.name}</span>
        <span className="ml-auto text-xs text-muted-foreground">{agentLine(step)}</span>
      </div>
      <div className="flex flex-col gap-3 px-4 py-3">
        {newestActivity.length > 0 ? (
          <ul className="space-y-0.5 font-mono text-[11px] text-muted-foreground" aria-label="Newest activity">
            {newestActivity.map((line, index) => (
              <li key={`${index}-${line}`} className="truncate">
                {line}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No output of the agent yet.</p>
        )}
        {queuedSteers > 0 ? (
          <p className="text-xs text-muted-foreground">{plural(queuedSteers, 'steer waits', 'steers wait')} for the agent.</p>
        ) : null}
        <ThreadComposer item={item} />
      </div>
    </section>
  );
}
