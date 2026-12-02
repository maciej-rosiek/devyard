import { Navigation } from 'lucide-react';
import type { ItemDetail, MessageView } from '../../../../src/api/contract.ts';
import type { SteerMode, SteerState } from '../../../../src/domain/work.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { AttachmentList } from '../../components/attachment-list.tsx';
import { MessageMarkdown } from '../../components/item-markdown.tsx';
import { EmptyState } from '../../components/ui/field.tsx';
import { cn } from '../../lib/cn.ts';
import { formatDateTime } from '../../lib/format.ts';
import { ThreadComposer } from './thread-composer.tsx';

const STEER_LABELS: Record<SteerMode, string> = { now: 'Steer now', queue: 'Queued steer' };

const STEER_STATE_LABELS: Record<SteerState, string> = {
  queued: 'waiting for the agent',
  delivered: 'delivered',
  cancelled: 'cancelled',
  kept: 'kept as a message: the item reached a person first',
};

function SteerLabel({ item, message }: { item: ItemDetail; message: MessageView }) {
  const cancel = useTeamMutation('cancelSteer');
  if (message.steer === null) return null;
  return (
    <div className="mb-1.5 flex items-center gap-2">
      <Badge tone={message.steer.state === 'queued' ? 'accent' : 'outline'}>
        <Navigation />
        {STEER_LABELS[message.steer.mode]}
      </Badge>
      <span className="text-[11px] text-muted-foreground">{STEER_STATE_LABELS[message.steer.state]}</span>
      {message.steer.state === 'queued' ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate({ params: { key: item.key, message: message.id }, body: {} })}
        >
          Cancel
        </Button>
      ) : null}
    </div>
  );
}

export function ThreadTab({ item }: { item: ItemDetail }) {
  return (
    <div className="flex flex-col gap-3">
      {item.attachments.length > 0 ? (
        <article className="rounded-lg border border-border bg-surface px-4 py-3">
          <div className="text-xs font-medium">Attachments of the item</div>
          <AttachmentList attachments={item.attachments} />
        </article>
      ) : null}
      {item.messages.length === 0 ? <EmptyState title="No message yet">Devyard writes here after each step, and so can you.</EmptyState> : null}
      {item.messages.map((message) => (
        <article
          key={message.id}
          className={cn('rounded-lg border border-border px-4 py-3', message.author === 'person' ? 'bg-muted/50' : 'bg-surface')}
        >
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium">{message.author === 'person' ? (message.userName ?? 'A person') : 'Devyard'}</span>
            <span className="text-faint-foreground">{formatDateTime(message.createdAt)}</span>
          </div>
          <SteerLabel item={item} message={message} />
          {message.body === '' ? null : <MessageMarkdown item={item} message={message} />}
          <AttachmentList attachments={message.attachments} />
        </article>
      ))}
      {item.archived ? null : <ThreadComposer item={item} />}
    </div>
  );
}
