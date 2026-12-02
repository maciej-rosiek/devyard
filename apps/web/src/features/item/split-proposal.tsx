import { Plus, Split, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ItemDetail } from '@devyard/server/api/contract.ts';
import type { ProposedSplit, SplitChild } from '@devyard/server/domain/work.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText, TextArea, TextInput } from '../../components/ui/field.tsx';
import { formatAge, plural } from '../../lib/format.ts';
import { Markdown } from '../../lib/markdown.tsx';
import { useNow } from '../../lib/use-now.ts';

interface DraftChild {
  id: number;
  title: string;
  description: string;
  repositories: string;
  preview: boolean;
}

const MINIMUM_CHILDREN = 2;
let draftCount = 0;

function draftOf(child: SplitChild): DraftChild {
  draftCount += 1;
  return { id: draftCount, title: child.title, description: child.description, repositories: child.repositories.join(', '), preview: false };
}

function childOf(draft: DraftChild): SplitChild {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    repositories: draft.repositories.split(/[\s,]+/).filter((name) => name !== ''),
  };
}

interface ChildEditorProps {
  index: number;
  draft: DraftChild;
  repositoryHint: string;
  onChange: (draft: DraftChild) => void;
  onRemove: () => void;
}

function ChildEditor({ index, draft, repositoryHint, onChange, onRemove }: ChildEditorProps) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
      <div className="flex items-center gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground tabular-nums">
          {index + 1}
        </span>
        <TextInput
          aria-label={`Title of item ${index + 1}`}
          value={draft.title}
          onChange={(event) => onChange({ ...draft, title: event.target.value })}
          placeholder="Title"
          className="font-medium"
        />
        <Button size="icon" variant="ghost" aria-label={`Remove item ${index + 1}`} title="Remove" onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>
      <div className="pl-7">
        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
          <span>Description, in Markdown</span>
          <Button variant="link" size="sm" onClick={() => onChange({ ...draft, preview: !draft.preview })}>
            {draft.preview ? 'Edit' : 'Preview'}
          </Button>
        </div>
        {draft.preview ? (
          <div className="min-h-16 rounded-md border border-border px-2.5 py-2">
            <Markdown text={draft.description || '_No description_'} />
          </div>
        ) : (
          <TextArea
            rows={3}
            aria-label={`Description of item ${index + 1}`}
            value={draft.description}
            onChange={(event) => onChange({ ...draft, description: event.target.value })}
          />
        )}
        <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">Repositories</span>
          <TextInput
            value={draft.repositories}
            onChange={(event) => onChange({ ...draft, repositories: event.target.value })}
            placeholder={repositoryHint}
            className="h-7 font-mono text-[12px]"
          />
        </label>
      </div>
    </li>
  );
}

export function SplitProposal({ item, proposal }: { item: ItemDetail; proposal: ProposedSplit }) {
  const approve = useTeamMutation('approveSplit');
  const discard = useTeamMutation('discardSplit');
  const now = useNow(30_000);
  const [drafts, setDrafts] = useState(() => proposal.children.map(draftOf));
  const children = drafts.map(childOf);
  const untitled = children.some((child) => child.title === '');
  const pending = approve.isPending || discard.isPending;
  const repositoryHint = item.repositories.join(', ') || 'acme-web, acme-api';

  const change = (next: DraftChild) => setDrafts((previous) => previous.map((draft) => (draft.id === next.id ? next : draft)));
  const remove = (id: number) => setDrafts((previous) => previous.filter((draft) => draft.id !== id));
  const add = () => setDrafts((previous) => [...previous, draftOf({ title: '', description: '', repositories: [] })]);

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent-soft/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-semibold">
          <Split className="size-4 text-accent" />
          Devyard proposes to split this item into {plural(proposal.children.length, 'item', 'items')}
        </h2>
        <span className="text-xs text-muted-foreground">Proposed {formatAge(proposal.proposedAt, now)}</span>
      </div>
      <p className="text-muted-foreground">
        Edit, remove or add items. Devyard creates them as new items; this one waits and moves to done when all of them are finished.
      </p>
      <ol className="flex flex-col gap-2">
        {drafts.map((draft, index) => (
          <ChildEditor
            key={draft.id}
            index={index}
            draft={draft}
            repositoryHint={repositoryHint}
            onChange={change}
            onRemove={() => remove(draft.id)}
          />
        ))}
      </ol>
      <div>
        <Button size="sm" variant="ghost" onClick={add}>
          <Plus />
          Add an item
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={pending || item.agentRunning || children.length < MINIMUM_CHILDREN || untitled}
          onClick={() => approve.mutate({ params: { key: item.key }, body: { children } })}
        >
          Create {plural(children.length, 'item', 'items')}
        </Button>
        <Button disabled={pending} onClick={() => discard.mutate({ params: { key: item.key }, body: {} })}>
          Discard
        </Button>
        {children.length < MINIMUM_CHILDREN ? <span className="text-xs text-muted-foreground">A split makes at least two items.</span> : null}
        {untitled && children.length >= MINIMUM_CHILDREN ? <span className="text-xs text-muted-foreground">Each item needs a title.</span> : null}
      </div>
      <ErrorText error={approve.error ?? discard.error} />
    </section>
  );
}
