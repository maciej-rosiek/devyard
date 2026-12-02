import { useState } from 'react';
import type { WorkflowSummary } from '../../../../src/api/contract.ts';
import { Composer } from '../../components/composer/composer.tsx';
import { useAttachments } from '../../components/composer/use-attachments.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { ErrorText, Label, TextInput } from '../../components/ui/field.tsx';
import { Select } from '../../components/ui/select.tsx';

interface NewItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflows: WorkflowSummary[];
}

export function NewItemDialog({ open, onOpenChange, workflows }: NewItemDialogProps) {
  const create = useTeamMutation('createItem');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [repositories, setRepositories] = useState('');
  const [workflow, setWorkflow] = useState(workflows[0]?.name ?? '');
  const files = useAttachments(null);

  const submit = () =>
    create.mutate(
      {
        body: {
          title: title.trim(),
          description,
          repositories: repositories.split(/[\s,]+/).filter((name) => name !== ''),
          workflow: workflow || (workflows[0]?.name ?? ''),
          attachments: files.ids,
        },
      },
      {
        onSuccess: () => {
          setTitle('');
          setDescription('');
          setRepositories('');
          files.clear();
          onOpenChange(false);
        },
      },
    );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New item"
      description="Devyard takes it when a slot is free."
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" disabled={title.trim() === '' || create.isPending} onClick={submit}>
            Create
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <Label>Title</Label>
          <TextInput value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Show the site in the report header" autoFocus />
        </div>
        <div>
          <Label>Description</Label>
          <Composer
            rows={5}
            value={description}
            onChange={setDescription}
            attachments={files}
            placeholder="What a user needs, and why. Paste screenshots or attach files"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label hint="Empty: the specify step finds them">Repositories</Label>
            <TextInput value={repositories} onChange={(event) => setRepositories(event.target.value)} placeholder="acme-web" />
          </div>
          <div>
            <Label hint="The phases the item goes through">Workflow</Label>
            <Select
              value={workflow || (workflows[0]?.name ?? '')}
              onChange={setWorkflow}
              ariaLabel="Workflow"
              className="w-full"
              options={workflows.map((candidate) => ({ value: candidate.name, label: candidate.title }))}
            />
          </div>
        </div>
        <ErrorText error={create.error} />
      </div>
    </Dialog>
  );
}
