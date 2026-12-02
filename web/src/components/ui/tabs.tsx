import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

interface TabDefinition {
  value: string;
  label: ReactNode;
  content: ReactNode;
}

interface TabsProps {
  tabs: TabDefinition[];
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  listClassName?: string;
  panelClassName?: string;
}

export function Tabs({ tabs, value, onValueChange, className, listClassName, panelClassName }: TabsProps) {
  return (
    <BaseTabs.Root value={value} onValueChange={(next) => onValueChange(String(next))} className={cn('flex min-h-0 flex-col', className)}>
      <BaseTabs.List className={cn('relative z-0 flex gap-1 border-b border-border', listClassName)}>
        {tabs.map((tab) => (
          <BaseTabs.Tab
            key={tab.value}
            value={tab.value}
            className="flex h-9 cursor-pointer items-center gap-1.5 px-2 text-[13px] font-medium text-muted-foreground outline-none select-none hover:text-foreground data-active:text-foreground"
          >
            {tab.label}
          </BaseTabs.Tab>
        ))}
        <BaseTabs.Indicator className="absolute bottom-[-1px] left-0 z-[-1] h-0.5 w-[var(--active-tab-width)] translate-x-[var(--active-tab-left)] bg-foreground transition-[translate,width] duration-200 ease-out" />
      </BaseTabs.List>
      {tabs.map((tab) => (
        <BaseTabs.Panel key={tab.value} value={tab.value} className={cn('min-h-0 flex-1 pt-4 outline-none', panelClassName)}>
          {tab.content}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  );
}

interface SegmentedProps<Value extends string> {
  value: Value;
  options: readonly { value: Value; label: ReactNode }[];
  onChange: (value: Value) => void;
  className?: string;
}

export function Segmented<Value extends string>({ value, options, onChange, className }: SegmentedProps<Value>) {
  return (
    <div role="radiogroup" className={cn('inline-flex h-7 items-center rounded-md border border-border bg-muted p-0.5', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-full cursor-pointer rounded px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground',
            option.value === value && 'bg-surface text-foreground shadow-xs',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
