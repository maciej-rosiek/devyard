import { useState } from 'react';
import { Navigation, Square } from 'lucide-react';
import type { ItemDetail } from '@devyard/server/api/contract.ts';
import type { SteerMode } from '@devyard/server/domain/work.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { Composer } from '../../components/composer/composer.tsx';
import { useAttachments } from '../../components/composer/use-attachments.ts';
import { ErrorText } from '../../components/ui/field.tsx';

const STEER_PLACEHOLDER =
  'Steer the running agent: Steer now hands it your words after its current tool call, Queue after this run. A step in a container stops and runs again with them.';

export function ThreadComposer({ item }: { item: ItemDetail }) {
  const post = useTeamMutation('message');
  const steer = useTeamMutation('steer');
  const stop = useTeamMutation('stopStep');
  const [text, setText] = useState('');
  const files = useAttachments(item.key);
  const busy = files.uploading || post.isPending || steer.isPending;
  const canSend = (text.trim() !== '' || files.ids.length > 0) && !busy;
  const canSteer = text.trim() !== '' && !busy;
  const cleared = {
    onSuccess: () => {
      setText('');
      files.clear();
    },
  };
  const send = () => post.mutate({ params: { key: item.key }, body: { text: text.trim(), attachments: files.ids } }, cleared);
  const sendSteer = (mode: SteerMode) =>
    steer.mutate({ params: { key: item.key }, body: { text: text.trim(), mode, attachments: files.ids } }, cleared);
  return (
    <div>
      <Composer
        value={text}
        onChange={setText}
        attachments={files}
        placeholder={item.agentRunning ? STEER_PLACEHOLDER : 'Write to Devyard. The next step reads the thread and its attachments.'}
        actions={
          item.agentRunning ? (
            <>
              <Button size="sm" variant="ghost" disabled={stop.isPending} onClick={() => stop.mutate({ params: { key: item.key }, body: {} })}>
                <Square />
                Stop step
              </Button>
              <Button size="sm" disabled={!canSteer} onClick={() => sendSteer('queue')}>
                Queue for after this run
              </Button>
              <Button variant="primary" size="sm" disabled={!canSteer} onClick={() => sendSteer('now')}>
                <Navigation />
                Steer now
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" disabled={!canSteer} onClick={() => sendSteer('queue')}>
                Queue for the next agent run
              </Button>
              <Button variant="primary" size="sm" disabled={!canSend} onClick={send}>
                Send
              </Button>
            </>
          )
        }
      />
      <ErrorText error={post.error ?? steer.error ?? stop.error} />
    </div>
  );
}
