import type { ReactNode } from 'react';
import { ActivityMenu } from '../../features/activity/activity-menu.tsx';

export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
      <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium">{title}</div>
      <div className="flex items-center gap-2">
        {children}
        <ActivityMenu />
      </div>
    </header>
  );
}
