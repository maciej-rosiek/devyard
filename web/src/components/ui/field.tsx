import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

export function TextArea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 text-[13px] shadow-xs outline-none placeholder:text-faint-foreground focus:border-accent',
        className,
      )}
      {...props}
    />
  );
}

export function TextInput({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'h-8 w-full rounded-md border border-border bg-surface px-2.5 text-[13px] shadow-xs outline-none placeholder:text-faint-foreground focus:border-accent',
        className,
      )}
      {...props}
    />
  );
}

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-1.5">
      <div className="text-xs font-medium">{children}</div>
      {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="mt-2 text-xs text-danger">{error instanceof Error ? error.message : 'The request failed.'}</p>;
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center">
      {icon ? <div className="mb-1 text-faint-foreground [&_svg]:size-6">{icon}</div> : null}
      <div className="font-medium">{title}</div>
      {children ? <div className="max-w-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>
      {aside}
    </div>
  );
}
