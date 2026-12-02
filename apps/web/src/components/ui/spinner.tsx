import { cn } from '../../lib/cn.ts';

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Running"
      className={cn('inline-block size-3 shrink-0 rounded-full border-[1.5px] border-accent/25 border-t-accent', className)}
      style={{ animation: 'devyard-spin 0.8s linear infinite' }}
    />
  );
}
