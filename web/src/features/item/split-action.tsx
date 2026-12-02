import { Split } from 'lucide-react';
import { useState } from 'react';
import type { ItemDetail } from '../../../../src/api/contract.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { ErrorText, Label, TextArea } from '../../components/ui/field.tsx';

function splitBlock(item: ItemDetail): string | null {
  if (item.agentRunning || item.steps.some((step) => step.state === 'running')) return 'Devyard works on the item; wait until the step ends';
  if (item.proposedSplit) return 'A split is proposed already: create or discard it first';
  return null;
}

export function SplitAction({ item }: { item: ItemDetail }) {
  const split = useTeamMutation('split');
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  if (!item.workflow.splits || item.splitInto.length > 0 || item.phase.kind === 'done') return null;
  const blocked = splitBlock(item);

  const submit = () =>
    split.mutate(
      { params: { key: item.key }, body: { comment: comment.trim() } },
      {
        onSuccess: () => {
          setComment('');
          setOpen(false);
        },
      },
    );

  return (
    <>
      <Button
        size="sm"
        disabled={blocked !== null}
        title={blocked ?? 'Let an agent propose items to split this one into'}
        onClick={() => setOpen(true)}
      >
        <Split />
        Split
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Split the item"
        description="An agent proposes the items to split this one into. You edit the proposal before Devyard creates any item."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={split.isPending} onClick={submit}>
              Propose a split
            </Button>
          </>
        }
      >
        <Label hint="Optional. How to cut the item; the agent reads it with the description.">Comment</Label>
        <TextArea
          rows={3}
          autoFocus
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="For example: one item for the API, one for the web app"
        />
        <ErrorText error={split.error} />
      </Dialog>
    </>
  );
}
