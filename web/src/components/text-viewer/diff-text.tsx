import { cn } from '../../lib/cn.ts';

function lineTone(line: string): string {
  if (line.startsWith('@@')) return 'bg-accent-soft text-accent';
  if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ')) return 'text-muted-foreground font-semibold';
  if (line.startsWith('+')) return 'bg-success-soft text-success';
  if (line.startsWith('-')) return 'bg-danger-soft text-danger';
  return '';
}

export function DiffText({ text, wrap }: { text: string; wrap: boolean }) {
  return (
    <pre className="min-w-fit font-mono text-[12px] leading-5">
      {text.split('\n').map((line, index) => (
        <div key={index} className={cn('px-3', wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre', lineTone(line))}>
          {line === '' ? ' ' : line}
        </div>
      ))}
    </pre>
  );
}
