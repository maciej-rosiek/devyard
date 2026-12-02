import { useResizablePanel } from './resizable.tsx';
import { ArrowUp, Bot, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChatProposal, ChatView } from '../../../../src/api/contract.ts';
import { useChat, useItem, useTeamMutation } from '../../api/queries.ts';
import { Markdown } from '../../lib/markdown.tsx';
import { Button } from '../ui/button.tsx';
import { AttachmentList } from '../attachment-list.tsx';
import { useItemLinks } from '../item-markdown.tsx';
import { Composer } from '../composer/composer.tsx';
import { useAttachments } from '../composer/use-attachments.ts';
import { ErrorText } from '../ui/field.tsx';
import { Spinner } from '../ui/spinner.tsx';

const BOARD_SCOPE = 'board';

const SUGGESTIONS = {
  item: ['Summarize the decisions so far', 'Explain the open questions', 'I want to change the direction: '],
  board: ['What is Devyard working on?', 'Write a ticket from my requirements', 'Take over the issue '],
};

function ProposalCard({ scope, proposal }: { scope: string; proposal: ChatProposal }) {
  const createItem = useTeamMutation('createItem');
  const redirect = useTeamMutation('action');
  const pending = createItem.isPending || redirect.isPending;
  const applied = createItem.isSuccess || redirect.isSuccess;
  const apply = () => {
    if (proposal.kind === 'start') {
      createItem.mutate({
        body: { title: proposal.title, description: proposal.description, repositories: proposal.repositories, workflow: proposal.workflow },
      });
    } else {
      redirect.mutate({ params: { key: scope, action: 'redirect' }, body: { text: proposal.description } });
    }
  };
  return (
    <div className="mt-2 rounded-lg border border-border bg-background p-3">
      <div className="text-xs font-semibold">{proposal.kind === 'start' ? 'Start an item' : 'Change the direction'}</div>
      <div className="mt-1 font-medium">{proposal.title}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{proposal.repositories.join(', ') || 'The specify step finds the repositories'}</div>
      <div className="mt-2">
        {applied ? (
          <span className="text-xs text-success">Applied.</span>
        ) : (
          <Button size="sm" variant="primary" disabled={pending} onClick={apply}>
            {proposal.kind === 'start' ? 'Start' : 'Apply'}
          </Button>
        )}
      </div>
      <ErrorText error={createItem.error ?? redirect.error} />
    </div>
  );
}

function Messages({ chat, scope, onSuggestion }: { chat: ChatView | undefined; scope: string; onSuggestion: (text: string) => void }) {
  const end = useRef<HTMLDivElement>(null);
  const count = chat?.messages.length ?? 0;
  const links = useItemLinks(useItem(scope === BOARD_SCOPE ? '' : scope).data, '');
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [count, chat?.running]);

  if (!chat || chat.messages.length === 0) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <p className="text-muted-foreground">Ask anything. The agent reads the code, the specs and the runs of Devyard.</p>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS[scope === BOARD_SCOPE ? 'board' : 'item'].map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => onSuggestion(text)}
              className="cursor-pointer rounded-full border border-border px-2.5 py-1 text-xs hover:bg-hover"
            >
              {text.trim()}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 p-4">
      {chat.messages.map((message, index) =>
        message.role === 'person' ? (
          <div key={index} className="ml-8 flex flex-col items-end self-end">
            {message.text === '' ? null : (
              <div className="rounded-lg bg-primary px-3 py-2 whitespace-pre-wrap text-primary-foreground">{message.text}</div>
            )}
            <AttachmentList attachments={message.attachments} className="items-end" />
          </div>
        ) : (
          <div key={index} className="mr-4">
            <Markdown text={message.text} links={links} />
            {message.proposal ? <ProposalCard scope={scope} proposal={message.proposal} /> : null}
          </div>
        ),
      )}
      {chat.running ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Spinner />
          The agent works
        </div>
      ) : null}
      <div ref={end} />
    </div>
  );
}

export function AgentDrawer({ itemKey, onClose }: { itemKey: string | null; onClose: () => void }) {
  const scope = itemKey ?? BOARD_SCOPE;
  const chat = useChat(scope);
  const say = useTeamMutation('say');
  const stop = useTeamMutation('stopChat');
  const [draft, setDraft] = useState('');
  const files = useAttachments(null);
  const canSend = (draft.trim() !== '' || files.ids.length > 0) && !files.uploading && !say.isPending;

  const { width, handle } = useResizablePanel({ id: 'agent-drawer', label: 'agent panel', initial: 380, min: 300, max: 800, edge: 'left' });
  const send = () => {
    if (!canSend) return;
    say.mutate(
      { params: { scope }, body: { text: draft.trim(), attachments: files.ids } },
      {
        onSuccess: () => {
          setDraft('');
          files.clear();
        },
      },
    );
  };

  return (
    <>
      {handle}
      <aside style={{ width }} className="flex shrink-0 flex-col border-l border-border bg-surface">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2 font-medium">
            <Bot className="size-4" />
            Agent
            <span className="font-mono text-[11px] text-muted-foreground">{itemKey ?? 'board'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the agent"
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-hover hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Messages chat={chat.data} scope={scope} onSuggestion={setDraft} />
        </div>
        <div className="border-t border-border p-3">
          <Composer
            value={draft}
            onChange={setDraft}
            attachments={files}
            placeholder={
              chat.data?.stoppable ? 'The agent answers. A new message waits for its turn.' : itemKey ? `Ask about ${itemKey}` : 'Ask about Devyard'
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
            actions={
              <>
                {chat.data?.stoppable ? (
                  <Button size="sm" variant="ghost" disabled={stop.isPending} onClick={() => stop.mutate({ params: { scope }, body: {} })}>
                    <Square />
                    Stop
                  </Button>
                ) : null}
                <Button variant="primary" size="icon" disabled={!canSend} onClick={send} aria-label="Send">
                  <ArrowUp />
                </Button>
              </>
            }
          />
          <ErrorText error={say.error ?? stop.error} />
        </div>
      </aside>
    </>
  );
}
