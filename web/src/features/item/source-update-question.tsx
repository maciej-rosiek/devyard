import { CircleHelp } from 'lucide-react';
import type { SourceUpdateView } from '../../../../src/api/contract.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';
import { sourceUpdateMoment, sourceUpdateQuestion } from '../../lib/source-update-text.ts';

interface SourceUpdateQuestionProps {
  itemKey: string;
  update: SourceUpdateView;
  onAnswered?: () => void;
}

export function SourceUpdateQuestion({ itemKey, update, onAnswered }: SourceUpdateQuestionProps) {
  const answer = useTeamMutation('sourceUpdate');
  const send = (apply: boolean) => answer.mutate({ params: { key: itemKey }, body: { apply } }, { onSuccess: () => onAnswered?.() });
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-accent/30 bg-accent-soft px-4 py-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CircleHelp className="size-3.5 text-accent" />
        {sourceUpdateMoment(update.moment)}
      </div>
      <p className="font-medium">{sourceUpdateQuestion(update)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" disabled={answer.isPending} onClick={() => send(true)}>
          Update {update.sourceName}
        </Button>
        <Button size="sm" disabled={answer.isPending} onClick={() => send(false)}>
          Skip
        </Button>
      </div>
      <ErrorText error={answer.error} />
    </div>
  );
}
