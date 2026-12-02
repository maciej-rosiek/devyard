import { FileText, MessageSquareWarning } from 'lucide-react';
import { MessageMarkdown } from '../../components/item-markdown.tsx';
import { useState, type ReactNode } from 'react';
import type { ActionRequest, ItemDetail } from '@devyard/server/api/contract.ts';
import type { SourceUpdateAnswer } from '@devyard/server/domain/work.ts';
import { RUN_FAILED_STEP_AGAIN } from '@devyard/server/domain/workflow.ts';
import type { PersonAction } from '@devyard/server/domain/workflow.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { SourceUpdateConfirm } from '../../components/source-update-confirm.tsx';
import { Tooltip } from '../../components/ui/tooltip.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Composer } from '../../components/composer/composer.tsx';
import { useAttachments } from '../../components/composer/use-attachments.ts';
import type { Attachments } from '../../components/composer/use-attachments.ts';
import { ErrorText } from '../../components/ui/field.tsx';
import { plural } from '../../lib/format.ts';
import { sourceUpdateConfirmation } from '../../lib/source-update-text.ts';
import { MockBoards } from './mock-boards.tsx';
import { QuestionsForm, useQuestionAnswers } from './questions-form.tsx';
import { ChangesSummary, Evidence, PullRequests } from './review-evidence.tsx';

const PUBLISH_AGAIN_LABEL = 'Push to the pull requests';

const TITLES: Record<ItemDetail['phase']['form'], string> = {
  none: '',
  questions: 'Devyard has questions',
  session: 'This item needs a local session',
  'spec-review': 'Review the spec',
  'code-review': 'Review the change',
};

function ReviewPoints({ item }: { item: ItemDetail }) {
  if (item.reviewPoints.length === 0) return null;
  return (
    <div className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3">
      <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-warning">
        <MessageSquareWarning className="size-4" />
        {plural(item.reviewPoints.length, 'point', 'points')} {item.phase.form === 'session' ? 'to decide' : 'to check before you approve'}
      </div>
      <ol className="list-decimal space-y-1 pl-5">
        {item.reviewPoints.map((point) => (
          <li key={`${point.step}-${point.text}`}>
            {point.fromReviewer ? <span className="mr-1.5 rounded bg-violet-soft px-1 text-[11px] font-medium text-violet">Reviewer</span> : null}
            {point.text}
          </li>
        ))}
      </ol>
    </div>
  );
}

function AgentMessage({ item }: { item: ItemDetail }) {
  const message = item.messages.findLast((candidate) => candidate.author === 'devyard');
  if (!message || message.body === '') return null;
  return (
    <details className="rounded-lg border border-border bg-surface px-4 py-3">
      <summary className="cursor-pointer font-medium">The message of the agent</summary>
      <MessageMarkdown item={item} message={message} className="mt-2" />
    </details>
  );
}

function publishLabel(item: ItemDetail, action: PersonAction): string {
  return action.runs === 'publish' && item.links.some((link) => link.pullRequestUrl !== '') ? PUBLISH_AGAIN_LABEL : action.label;
}

interface CommentBoxProps {
  item: ItemDetail;
  text: string;
  onChange: (text: string) => void;
  textActions: PersonAction[];
  plainActions: PersonAction[];
  files: Attachments;
}

function labels(actions: PersonAction[]): string {
  return actions.map((action) => `"${action.label}"`).join(', ');
}

function CommentBox({ item, text, onChange, textActions, plainActions, files }: CommentBoxProps) {
  const hint = [
    textActions.length > 0 ? `${labels(textActions)} ${textActions.length === 1 ? 'needs' : 'need'} a comment.` : '',
    plainActions.length > 0 ? `${labels(plainActions)} ${plainActions.length === 1 ? 'takes' : 'take'} it along when you write one.` : '',
  ]
    .filter((line) => line !== '')
    .join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <Composer
        value={text}
        onChange={onChange}
        attachments={files}
        placeholder={
          item.mockBoards.length > 0 ? 'Your comments on the mocks, for example: good, take B with the colors of C' : 'Your comments for Devyard'
        }
      />
      <span className="text-xs text-muted-foreground">
        {hint} The comment and its attachments go to the thread of the item, which the next step reads.
      </span>
    </div>
  );
}

export function hasActionPanel(item: ItemDetail): boolean {
  const form = item.phase.form;
  return (
    !item.archived &&
    item.phase.kind === 'person' &&
    (item.failedPhase !== null || !(form === 'none' && item.phase.actions.length === 0 && item.mockBoards.length === 0))
  );
}

interface ActionPanelProps {
  item: ItemDetail;
  onOpenFile: (path: string) => void;
  onOpenChanges: (scope?: string) => void;
}

export function ActionPanel({ item, onOpenFile, onOpenChanges }: ActionPanelProps) {
  const act = useTeamMutation('action');
  const questions = useQuestionAnswers(item.questions);
  const [text, setText] = useState('');
  const [asking, setAsking] = useState<{ action: PersonAction; request: ActionRequest } | null>(null);
  const files = useAttachments(item.key);
  const form = item.phase.form;
  if (!hasActionPanel(item)) return null;

  const running = item.steps.some((step) => step.state === 'running');
  const plainActions = item.phase.actions.filter((action) => !action.requiresText);
  const textActions = item.phase.actions.filter((action) => action.requiresText);
  const spec = item.itemDocFiles?.find((path) => path.endsWith('/spec.md'));

  const run = (action: PersonAction, request: ActionRequest, sourceUpdate?: SourceUpdateAnswer) =>
    act.mutate(
      { params: { key: item.key, action: action.id }, body: { ...request, sourceUpdate, attachments: files.ids } },
      {
        onSuccess: () => {
          setText('');
          setAsking(null);
          files.clear();
        },
      },
    );

  const start = (action: PersonAction, request: ActionRequest) => {
    if (item.sourceUpdatePreviews.actions[action.id]) {
      act.reset();
      setAsking({ action, request });
    } else run(action, request);
  };
  const askedPreview = asking ? item.sourceUpdatePreviews.actions[asking.action.id] : undefined;

  const buttonOf = (action: PersonAction, request: ActionRequest): ReactNode => {
    const button = (
      <Button
        key={action.id}
        variant={action.style}
        disabled={act.isPending || files.uploading || (action.runs !== null && running) || (action.requiresText && text.trim() === '')}
        onClick={() => start(action, request)}
      >
        {publishLabel(item, action)}
      </Button>
    );
    const hint = action.description || (action.runs === 'publish' ? 'The agent commits, pushes and opens or updates the draft pull requests' : '');
    return hint === '' ? (
      button
    ) : (
      <Tooltip key={action.id} content={hint}>
        {button}
      </Tooltip>
    );
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{TITLES[form] || item.phase.title}</h2>
        {form === 'spec-review' && spec ? (
          <Button variant="link" size="sm" onClick={() => onOpenFile(spec)}>
            <FileText />
            Open the spec
          </Button>
        ) : null}
      </div>

      {form === 'session' && item.note ? <p className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3">{item.note}</p> : null}
      {form === 'session' ? <ReviewPoints item={item} /> : null}
      {form === 'session' ? <AgentMessage item={item} /> : null}
      {form === 'questions' ? <QuestionsForm questions={item.questions} state={questions} files={files} /> : null}
      {form === 'session' ? (
        <Composer rows={4} value={text} onChange={setText} attachments={files} placeholder="Your answer, or what the local session decided" />
      ) : null}
      {form === 'spec-review' || form === 'code-review' ? <ReviewPoints item={item} /> : null}
      {form === 'none' ? <MockBoards boards={item.mockBoards} /> : null}
      {form === 'none' && item.phase.actions.length > 0 ? (
        <CommentBox item={item} text={text} onChange={setText} textActions={textActions} plainActions={plainActions} files={files} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {form === 'none' ? item.phase.actions.map((action) => buttonOf(action, { text })) : null}
        {form === 'session' ? textActions.map((action) => buttonOf(action, { text })) : null}
        {form === 'none' ? null : plainActions.map((action) => buttonOf(action, form === 'questions' ? questions.request : {}))}
        {item.failedPhase ? (
          <Button
            variant="secondary"
            disabled={act.isPending || running}
            onClick={() => act.mutate({ params: { key: item.key, action: RUN_FAILED_STEP_AGAIN }, body: {} })}
            title={`Devyard runs the ${item.failedPhase.title} phase again, without a text`}
          >
            Run the step again
          </Button>
        ) : null}
        {running ? <span className="text-xs text-muted-foreground">A step runs now; publishing waits for it.</span> : null}
      </div>

      {(form === 'spec-review' || form === 'code-review') && textActions.length > 0 ? (
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <span className="font-medium">Changes needed?</span>
            <span className="text-xs text-muted-foreground">
              {form === 'code-review' ? 'Devyard builds again with your text.' : 'Devyard specifies again with your text.'}
            </span>
          </div>
          <Composer
            value={text}
            onChange={setText}
            attachments={files}
            placeholder={
              form === 'code-review'
                ? 'For example: use the theme text color for the table in the dark theme'
                : 'For example: keep the theme per site, not per browser'
            }
          />
          <div className="mt-2 flex justify-end gap-2">{textActions.map((action) => buttonOf(action, { text }))}</div>
        </div>
      ) : null}
      <ErrorText error={asking ? null : act.error} />
      <SourceUpdateConfirm
        ask={
          asking && askedPreview
            ? {
                title: publishLabel(item, asking.action),
                subject: `${item.key} ${item.title}`,
                question: sourceUpdateConfirmation(askedPreview),
                actionLabel: publishLabel(item, asking.action),
                updateTarget: askedPreview.sourceName,
              }
            : null
        }
        pending={act.isPending}
        error={act.error}
        onAnswer={(answer) => asking && run(asking.action, asking.request, answer)}
        onCancel={() => setAsking(null)}
      />

      {form === 'code-review' ? (
        <>
          <PullRequests item={item} onOpenChanges={onOpenChanges} />
          <ChangesSummary item={item} onOpenChanges={onOpenChanges} />
          <Evidence item={item} />
        </>
      ) : null}
    </section>
  );
}
