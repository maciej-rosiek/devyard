import { ArrowDown, ArrowUp, FolderOpen, Square } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ConversationView, ItemDetail, TurnView } from '../../../../src/api/contract.ts';
import type { PersonAction } from '../../../../src/domain/workflow.ts';
import { useConversation, useTeamMutation } from '../../api/queries.ts';
import { AttachmentList } from '../../components/attachment-list.tsx';
import { Composer } from '../../components/composer/composer.tsx';
import { useAttachments } from '../../components/composer/use-attachments.ts';
import { MessageMarkdown, useItemLinks } from '../../components/item-markdown.tsx';
import { Tooltip } from '../../components/ui/tooltip.tsx';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { cn } from '../../lib/cn.ts';
import { useFollowLatest } from '../../lib/follow-latest.ts';
import { formatDateTime, plural } from '../../lib/format.ts';
import { Markdown } from '../../lib/markdown.tsx';
import { CopyText } from './item-properties.tsx';
import { PAGE_WIDTH } from './page-width.ts';

function Messages({ item, conversation }: { item: ItemDetail; conversation: ConversationView }) {
  if (conversation.messages.length === 0 && conversation.turn === null) {
    return <p className="text-muted-foreground">The agent starts with the brief of the phase. Write to it here.</p>;
  }
  return (
    <>
      {conversation.messages.map((message) => (
        <article
          key={message.id}
          className={cn('rounded-lg border border-border px-4 py-3', message.author === 'person' ? 'ml-8 bg-muted/50' : 'mr-8 bg-surface')}
        >
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium">{message.author === 'person' ? (message.userName ?? 'A person') : 'Agent'}</span>
            <span className="text-faint-foreground">{formatDateTime(message.createdAt)}</span>
          </div>
          {message.body === '' ? null : <MessageMarkdown item={item} message={message} />}
          <AttachmentList attachments={message.attachments} />
        </article>
      ))}
    </>
  );
}

function RunningTurn({ item, turn, queued }: { item: ItemDetail; turn: TurnView; queued: number }) {
  const links = useItemLinks(item, '', turn.stepName);
  return (
    <article className="mr-8 rounded-lg border border-accent/40 bg-surface px-4 py-3" aria-label="The running turn">
      <div className="mb-1.5 flex items-center gap-2 text-xs">
        <Spinner />
        <span className="font-medium">The agent works</span>
        {queued > 0 ? <span className="text-muted-foreground">{plural(queued, 'message waits', 'messages wait')} for the next turn</span> : null}
      </div>
      {turn.answer.trim() === '' ? null : <Markdown text={turn.answer} links={links} />}
      {turn.activity.length > 0 ? (
        <ul className="mt-2 space-y-0.5 font-mono text-[11px] text-muted-foreground">
          {turn.activity.slice(-6).map((line, index) => (
            <li key={`${index}-${line}`} className="truncate">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

export function ConversationPanel({ item, children }: { item: ItemDetail; children?: ReactNode }) {
  const conversation = useConversation(item.key);
  const talk = useTeamMutation('talk');
  const stop = useTeamMutation('stopTurn');
  const act = useTeamMutation('action');
  const [text, setText] = useState('');
  const files = useAttachments(item.key);
  const latest = useFollowLatest();
  const running = conversation.data?.turn ?? null;
  const canSend = (text.trim() !== '' || files.ids.length > 0) && !files.uploading && !talk.isPending;
  const send = () => {
    if (!canSend) return;
    const sent = text.trim();
    talk.mutate(
      { params: { key: item.key }, body: { text: sent, attachments: files.ids } },
      {
        onSuccess: () => {
          setText((current) => (current.trim() === sent ? '' : current));
          files.clear();
        },
      },
    );
  };
  const take = (action: PersonAction) =>
    act.mutate({ params: { key: item.key, action: action.id }, body: { text: text.trim(), attachments: files.ids } });

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Conversation">
      <div className="relative min-h-0 flex-1">
        <div ref={latest.scroller} onScroll={latest.onScroll} className="h-full overflow-y-auto" aria-label="Messages">
          <div ref={latest.content} className={cn(PAGE_WIDTH, 'flex flex-col gap-5 pb-4')}>
            {children}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{item.phase.title}: work it out with the agent</h2>
              {item.worktreeDir ? (
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title="Open the worktree to run the apps">
                  <FolderOpen className="size-3.5 shrink-0" />
                  <CopyText text={item.worktreeDir} />
                </div>
              ) : null}
            </div>
            <div className="flex flex-col gap-3">
              {conversation.data ? <Messages item={item} conversation={conversation.data} /> : <Spinner />}
              {running && conversation.data ? <RunningTurn item={item} turn={running} queued={conversation.data.queued} /> : null}
            </div>
          </div>
        </div>
        {latest.following ? null : (
          <Button size="sm" className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-md" onClick={latest.jumpToLatest}>
            <ArrowDown />
            Jump to latest
          </Button>
        )}
      </div>
      <div className="shrink-0 border-t border-border pt-3 pb-4">
        <div className={cn(PAGE_WIDTH, 'flex flex-col gap-2')}>
          <Composer
            rows={3}
            value={text}
            onChange={setText}
            attachments={files}
            placeholder={running ? 'The agent works. A new message waits for the next turn.' : 'Tell the agent what to change, or what you see'}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
            actions={
              <>
                {running ? (
                  <Button size="sm" variant="ghost" disabled={stop.isPending} onClick={() => stop.mutate({ params: { key: item.key }, body: {} })}>
                    <Square />
                    Stop
                  </Button>
                ) : null}
                <Button variant="primary" size="sm" disabled={!canSend} onClick={send}>
                  <ArrowUp />
                  Send
                </Button>
              </>
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            {item.phase.actions.map((action) => (
              <Tooltip key={action.id} content={action.description || 'Devyard stops the agent, closes its session and moves the item on'}>
                <Button
                  variant={action.style}
                  disabled={act.isPending || files.uploading || (action.requiresText && text.trim() === '')}
                  onClick={() => take(action)}
                >
                  {action.label}
                </Button>
              </Tooltip>
            ))}
            <span className="text-xs text-muted-foreground">
              An action ends the session; the next phase reads the thread and the record of the agent.
            </span>
          </div>
          <ErrorText error={talk.error ?? stop.error ?? act.error} />
        </div>
      </div>
    </section>
  );
}
