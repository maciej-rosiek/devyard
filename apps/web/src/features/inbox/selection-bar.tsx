import { useState } from 'react';
import type { InboxEntryView, SettingsResponse } from '@devyard/server/api/contract.ts';
import { useBoard, useSettings, useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';
import { Select } from '../../components/ui/select.tsx';

export function watchWorkflow(settings: SettingsResponse | undefined, entry: InboxEntryView): string | undefined {
  return settings?.sources.flatMap((source) => source.watches).find((watch) => watch.name === entry.watchName)?.workflow;
}

export function useWorkflowChoice(entry: InboxEntryView | undefined) {
  const settings = useSettings();
  const board = useBoard();
  const workflows = board.data?.workflows ?? settings.data?.workflows ?? [];
  const [workflow, setWorkflow] = useState<string | null>(null);
  const chosen = workflow ?? (entry ? watchWorkflow(settings.data, entry) : undefined) ?? workflows[0]?.name ?? '';
  return { workflows, chosen, choose: setWorkflow };
}

interface SelectionBarProps {
  entries: InboxEntryView[];
  onClear: () => void;
}

export function SelectionBar({ entries, onClear }: SelectionBarProps) {
  const acceptSeveral = useTeamMutation('acceptSeveral');
  const { workflows, chosen, choose } = useWorkflowChoice(entries[0]);
  const accept = () => acceptSeveral.mutate({ body: { entries: entries.map((entry) => entry.id), workflow: chosen } }, { onSuccess: onClear });
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
      <span className="text-xs text-muted-foreground">{entries.length} selected</span>
      <Select
        value={chosen}
        onChange={choose}
        ariaLabel="Workflow"
        className="h-7 min-w-28"
        options={workflows.map((candidate) => ({ value: candidate.name, label: candidate.title }))}
      />
      <Button size="sm" variant="primary" disabled={acceptSeveral.isPending || chosen === ''} onClick={accept}>
        Accept {entries.length}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear}>
        Clear
      </Button>
      <ErrorText error={acceptSeveral.error} />
    </div>
  );
}
