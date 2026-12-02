import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Check, ListFilter } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { MenuLabel } from '../../components/ui/menu.tsx';
import { OWNER_CHOICES } from './inbox-filter.ts';
import type { InboxFilter } from './inbox-filter.ts';

interface FilterMenuProps {
  filter: InboxFilter;
  showOwner: boolean;
  statuses: { status: string; count: number }[];
  finishedParents: number;
  isDefault: boolean;
  onChange: (next: Partial<InboxFilter>) => void;
  onReset: () => void;
}

const ITEM = 'flex h-8 cursor-default items-center gap-2 rounded-md px-2 outline-none select-none data-highlighted:bg-hover';

function Tick({ shown }: { shown: boolean }) {
  return <span className="flex size-3.5 items-center justify-center">{shown ? <Check className="size-3.5" /> : null}</span>;
}

function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <BaseMenu.CheckboxItem checked={checked} onCheckedChange={onChange} closeOnClick={false} className={ITEM}>
      <Tick shown={checked} />
      {children}
    </BaseMenu.CheckboxItem>
  );
}

function filterSummary(filter: InboxFilter, showOwner: boolean): string {
  const owner = OWNER_CHOICES.find((choice) => choice.value === filter.owner)?.label ?? '';
  const hidden = filter.hiddenStatuses.length === 0 ? '' : `${filter.hiddenStatuses.length} hidden`;
  return [showOwner ? owner : '', hidden].filter((part) => part !== '').join(' · ') || 'Filter';
}

export function FilterMenu({ filter, showOwner, statuses, finishedParents, isDefault, onChange, onReset }: FilterMenuProps) {
  const toggleStatus = (status: string, shown: boolean) =>
    onChange({ hiddenStatuses: shown ? filter.hiddenStatuses.filter((hidden) => hidden !== status) : [...filter.hiddenStatuses, status] });
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger
        render={
          <Button size="sm" variant="ghost" className="max-w-full">
            <ListFilter />
            <span className="truncate">{filterSummary(filter, showOwner)}</span>
          </Button>
        }
      />
      <BaseMenu.Portal>
        <BaseMenu.Positioner className="z-50 outline-none" sideOffset={6} align="start">
          <BaseMenu.Popup className="max-h-[70vh] min-w-64 overflow-y-auto rounded-lg border border-border bg-surface p-1 text-[13px] shadow-panel outline-none">
            {showOwner ? (
              <>
                <MenuLabel>Owner</MenuLabel>
                <BaseMenu.RadioGroup
                  value={filter.owner}
                  onValueChange={(value: unknown) => {
                    const owner = OWNER_CHOICES.find((choice) => choice.value === value);
                    if (owner) onChange({ owner: owner.value });
                  }}
                >
                  {OWNER_CHOICES.map((choice) => (
                    <BaseMenu.RadioItem key={choice.value} value={choice.value} closeOnClick={false} className={ITEM}>
                      <Tick shown={filter.owner === choice.value} />
                      {choice.label}
                    </BaseMenu.RadioItem>
                  ))}
                </BaseMenu.RadioGroup>
              </>
            ) : null}
            <MenuLabel>Status</MenuLabel>
            {statuses.map(({ status, count }) => (
              <CheckRow key={status} checked={!filter.hiddenStatuses.includes(status)} onChange={(shown) => toggleStatus(status, shown)}>
                <span className="flex-1 truncate">{status === '' ? 'No status' : status}</span>
                <span className="text-faint-foreground">{count}</span>
              </CheckRow>
            ))}
            <MenuLabel>Parents</MenuLabel>
            <CheckRow checked={filter.showFinishedParents} onChange={(shown) => onChange({ showFinishedParents: shown })}>
              <span className="flex-1">Parents whose subtasks are all items or hidden</span>
              <span className="text-faint-foreground">{finishedParents}</span>
            </CheckRow>
            {isDefault ? null : (
              <BaseMenu.Item onClick={onReset} className={ITEM}>
                <Tick shown={false} />
                Reset
              </BaseMenu.Item>
            )}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
