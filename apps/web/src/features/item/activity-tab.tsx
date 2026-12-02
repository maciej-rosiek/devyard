import { Bot, CircleCheck, CircleX, Terminal, User } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ItemDetail, StepView } from '@devyard/server/api/contract.ts';
import { useLive } from '../../api/queries.ts';
import { ElapsedSince } from '../../components/item-badges.tsx';
import { SectionTitle } from '../../components/ui/field.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge } from '../../lib/format.ts';
import { MessageMarkdown } from '../../components/item-markdown.tsx';
import { useNow } from '../../lib/use-now.ts';

const TOOL_LABEL = /^([A-Za-z_]{2,24}): (.*)$/;

function verbOf(step: StepView): string {
  if (step.name.endsWith('-review')) return 'Reviewing';
  if (step.name.endsWith('-publish')) return 'Publishing';
  if (step.kind === 'command') return 'Running the gate';
  return step.phase === 'specifying' ? 'Specifying' : 'Working';
}

function ActivityLine({ line, newest }: { line: string; newest: boolean }) {
  const match = TOOL_LABEL.exec(line);
  return (
    <li className={cn('flex gap-2 border-l-2 border-transparent py-1 pl-2.5 font-mono text-[12px]', newest && 'border-accent bg-accent-soft/50')}>
      {match ? <span className="w-14 shrink-0 font-semibold text-muted-foreground">{match[1]}</span> : null}
      <span className="min-w-0 break-all">{match ? match[2] : line}</span>
    </li>
  );
}

function LivePanel({ item, step }: { item: ItemDetail; step: StepView }) {
  const live = useLive(item.key, true);
  const now = useNow();
  const activity = [...(live.data?.activity ?? [])].reverse();
  return (
    <section className="rounded-lg border border-accent/40 bg-surface">
      <div className="flex flex-wrap items-baseline gap-2 border-b border-border px-4 py-3">
        <Spinner className="self-center" />
        <span className="font-semibold">{verbOf(step)}</span>
        <span className="text-muted-foreground">for</span>
        <ElapsedSince startedAt={live.data?.startedAt ?? step.startedAt} className="font-medium" />
        <span className="font-mono text-[11px] text-muted-foreground">{step.name}</span>
      </div>
      <div className="px-4 py-3">
        <p className="mb-2 text-xs text-muted-foreground">
          {live.data?.lastOutputAt ? `Last output of the agent ${formatAge(live.data.lastOutputAt, now)}` : 'No output of the agent yet'}
        </p>
        {activity.length > 0 ? (
          <ol className="max-h-80 overflow-y-auto">
            {activity.map((line, index) => (
              <ActivityLine key={`${activity.length - index}`} line={line} newest={index === 0} />
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground">Devyard prepares the worktree and starts the agent.</p>
        )}
        {live.data && live.data.changedFiles.length > 0 ? (
          <div className="mt-4">
            <SectionTitle>Changed files ({live.data.changedFiles.length})</SectionTitle>
            <ul className="space-y-0.5 font-mono text-[12px]">
              {live.data.changedFiles.map((file) => (
                <li key={file} className="truncate">
                  {file}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

interface FeedEntry {
  id: string;
  at: string;
  icon: ReactNode;
  title: ReactNode;
  body: ReactNode;
}

function stepEntry(step: StepView): FeedEntry {
  const failed = step.state === 'failed' || step.state === 'cancelled';
  const icon = failed ? (
    <CircleX className="text-danger" />
  ) : step.kind === 'command' ? (
    <Terminal className="text-muted-foreground" />
  ) : (
    <CircleCheck className="text-success" />
  );
  return {
    id: step.id,
    at: step.endedAt ?? step.startedAt,
    icon,
    title: (
      <>
        <span className="font-mono text-[12px]">{step.name}</span> {failed ? 'failed' : 'finished'}
        {step.outcome ? <span className="text-muted-foreground"> with {step.outcome}</span> : null}
      </>
    ),
    body: step.summary[0] ? <p className="text-muted-foreground">{step.summary[0]}</p> : null,
  };
}

function feedOf(item: ItemDetail): FeedEntry[] {
  const steps = item.steps.filter((step) => step.state !== 'running').map(stepEntry);
  const messages = item.messages.map((message) => ({
    id: message.id,
    at: message.createdAt,
    icon: message.author === 'person' ? <User className="text-muted-foreground" /> : <Bot className="text-accent" />,
    title: <span>{message.author === 'person' ? (message.userName ?? 'A person') : 'Devyard'} wrote</span>,
    body: <MessageMarkdown item={item} message={message} className="line-clamp-4 text-muted-foreground" />,
  }));
  return [...steps, ...messages].sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
}

export function ActivityTab({ item }: { item: ItemDetail }) {
  const now = useNow(30_000);
  const running = item.steps.find((step) => step.state === 'running');
  const feed = feedOf(item);
  return (
    <div className="flex flex-col gap-5">
      {running ? <LivePanel item={item} step={running} /> : null}
      <ol className="relative flex flex-col">
        {feed.map((entry) => (
          <li
            key={entry.id}
            className="relative flex gap-3 pb-4 before:absolute before:top-6 before:bottom-0 before:left-[11px] before:w-px before:bg-border last:before:hidden"
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface [&_svg]:size-3.5">
              {entry.icon}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">{entry.title}</div>
                <span className="shrink-0 text-[11px] text-faint-foreground">{formatAge(entry.at, now)}</span>
              </div>
              {entry.body ? <div className="mt-1">{entry.body}</div> : null}
            </div>
          </li>
        ))}
        {feed.length === 0 && !running ? <p className="text-muted-foreground">Nothing happened yet.</p> : null}
      </ol>
    </div>
  );
}
