import type { ItemDetail } from '@devyard/server/api/contract.ts';
import { EmptyState } from '../../components/ui/field.tsx';
import { ActionPanel, hasActionPanel } from './action-panel.tsx';
import { ConversationPanel } from './conversation-panel.tsx';
import { RunningAgentCard, runningAgentStep } from './running-agent-card.tsx';
import { SourceUpdateQuestion } from './source-update-question.tsx';
import { SplitChildren } from './split-children.tsx';
import { SplitProposal } from './split-proposal.tsx';

export function inConversation(item: ItemDetail): boolean {
  return !item.archived && item.phase.kind === 'interactive';
}

export function waitsForPerson(item: ItemDetail): boolean {
  return hasActionPanel(item) || inConversation(item) || item.sourceUpdate !== null || item.proposedSplit !== null;
}

interface OverviewTabProps {
  item: ItemDetail;
  onOpenFile: (path: string) => void;
  onOpenChanges: (scope?: string) => void;
}

function SplitAndSourceQuestions({ item }: { item: ItemDetail }) {
  return (
    <>
      {item.sourceUpdate ? <SourceUpdateQuestion itemKey={item.key} update={item.sourceUpdate} /> : null}
      {item.proposedSplit ? <SplitProposal key={item.proposedSplit.proposedAt} item={item} proposal={item.proposedSplit} /> : null}
      {item.splitInto.length > 0 ? <SplitChildren item={item} /> : null}
    </>
  );
}

export function OverviewTab({ item, onOpenFile, onOpenChanges }: OverviewTabProps) {
  if (inConversation(item)) {
    return (
      <ConversationPanel item={item}>
        <SplitAndSourceQuestions item={item} />
      </ConversationPanel>
    );
  }
  const running = runningAgentStep(item);
  if (!running && !waitsForPerson(item) && item.splitInto.length === 0) {
    return (
      <EmptyState title="Nothing waits for you">
        {item.archived
          ? 'The item is archived.'
          : 'Devyard asks here when the item needs you: a review, questions, a session or an update of the source.'}
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {running ? <RunningAgentCard item={item} step={running} /> : null}
      <SplitAndSourceQuestions item={item} />
      <ActionPanel item={item} onOpenFile={onOpenFile} onOpenChanges={onOpenChanges} />
    </div>
  );
}
