import { useState } from 'react';
import type { BoardResponse, ItemCard } from '@devyard/server/api/contract.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { ErrorText, Label, TextArea } from '../../components/ui/field.tsx';
import { cn } from '../../lib/cn.ts';
import { defaultMergeTarget, mergeBlock } from './selection.ts';

interface MergeDialogProps {
  board: BoardResponse;
  cards: ItemCard[];
  onClose: () => void;
  onMerged: () => void;
}

export function MergeDialog({ board, cards, onClose, onMerged }: MergeDialogProps) {
  const merge = useTeamMutation('merge');
  const [into, setInto] = useState(() => defaultMergeTarget(board, cards));
  const [comment, setComment] = useState('');
  const blocked = mergeBlock(board, cards, into);
  const workflowOf = (card: ItemCard) => board.workflows.find((workflow) => workflow.name === card.workflow);

  const submit = () =>
    merge.mutate(
      { body: { keys: cards.map((card) => card.key), into, comment: comment.trim() } },
      {
        onSuccess: () => {
          onMerged();
          onClose();
        },
      },
    );

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Merge ${cards.length} items`}
      description="Devyard archives the other items as merged, and runs an agent on the item that stays to write one title and description from all of them."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={blocked !== null || merge.isPending} onClick={submit}>
            Merge into {into}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <fieldset>
          <legend className="contents">
            <Label hint="It keeps its key, branch and runs. The others are archived.">The item that stays</Label>
          </legend>
          <div className="flex flex-col gap-1.5">
            {cards.map((card) => {
              const workflow = workflowOf(card);
              const stays = card.key === into;
              return (
                <label
                  key={card.key}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors',
                    stays ? 'border-accent bg-accent-soft/50' : 'border-border hover:bg-hover',
                  )}
                >
                  <input
                    type="radio"
                    name="merge-into"
                    value={card.key}
                    checked={stays}
                    onChange={() => setInto(card.key)}
                    className="mt-0.5 size-3.5 cursor-pointer accent-[var(--color-accent)]"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="font-mono">{card.key}</span>
                      <span>{workflow?.title ?? card.workflow}</span>
                      {workflow?.merges === false ? <span className="text-warning">cannot merge</span> : null}
                      <span className={cn('ml-auto', stays ? 'font-medium text-accent' : '')}>{stays ? 'Stays' : `Merged into ${into}`}</span>
                    </span>
                    <span className="line-clamp-2 font-medium">{card.title}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div>
          <Label hint="Optional. The agent reads it with the items.">Comment</Label>
          <TextArea
            rows={3}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="For example: keep the scope of the first one; the others ask for the same filter"
          />
        </div>
        {blocked ? <p className="rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">{blocked}</p> : null}
        <ErrorText error={merge.error} />
      </div>
    </Dialog>
  );
}
