import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SourceUpdateAnswer } from '@devyard/server/domain/work.ts';
import { Button } from './ui/button.tsx';
import { Dialog } from './ui/dialog.tsx';
import { ErrorText } from './ui/field.tsx';

interface SourceUpdateAnswerButtonsProps {
  actionLabel: string;
  updateTarget: string;
  disabled: boolean;
  danger?: boolean;
  onAnswer: (answer: SourceUpdateAnswer) => void;
}

export function SourceUpdateAnswerButtons({ actionLabel, updateTarget, disabled, danger, onAnswer }: SourceUpdateAnswerButtonsProps) {
  return (
    <>
      <Button disabled={disabled} onClick={() => onAnswer('skip')}>
        {actionLabel} only
      </Button>
      <Button variant={danger ? 'danger' : 'primary'} disabled={disabled} onClick={() => onAnswer('apply')}>
        {actionLabel} and update {updateTarget}
      </Button>
    </>
  );
}

export function SourceUpdateNote({ question, children }: { question: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-accent/30 bg-accent-soft px-4 py-3">
      <p className="flex items-start gap-2 font-medium">
        <RefreshCw className="mt-0.5 size-3.5 shrink-0 text-accent" />
        {question}
      </p>
      {children}
    </div>
  );
}

export interface SourceUpdateAsk {
  title: string;
  subject: string;
  question: string;
  actionLabel: string;
  updateTarget: string;
  details?: ReactNode;
}

interface SourceUpdateConfirmProps {
  ask: SourceUpdateAsk | null;
  pending: boolean;
  error: unknown;
  onAnswer: (answer: SourceUpdateAnswer) => void;
  onCancel: () => void;
}

export function SourceUpdateConfirm({ ask, pending, error, onAnswer, onCancel }: SourceUpdateConfirmProps) {
  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={ask?.title ?? ''}
      description={ask?.subject}
      footer={
        <>
          <Button className="mr-auto" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {ask ? (
            <SourceUpdateAnswerButtons actionLabel={ask.actionLabel} updateTarget={ask.updateTarget} disabled={pending} onAnswer={onAnswer} />
          ) : null}
        </>
      }
    >
      {ask ? <SourceUpdateNote question={ask.question}>{ask.details}</SourceUpdateNote> : null}
      <ErrorText error={error} />
    </Dialog>
  );
}
