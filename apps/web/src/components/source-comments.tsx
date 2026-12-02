import { ExternalLink } from 'lucide-react';
import type { SourceComment } from '@devyard/server/domain/work.ts';
import { formatAge, formatDateTime } from '../lib/format.ts';
import { Markdown } from '../lib/markdown.tsx';
import { useNow } from '../lib/use-now.ts';

function oldestFirst(comments: SourceComment[]): SourceComment[] {
  return [...comments].sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
}

export function SourceComments({ comments, issueUrl }: { comments: SourceComment[]; issueUrl: string }) {
  const now = useNow(30_000);
  if (comments.length === 0) return null;
  return (
    <section className="mt-2 flex flex-col gap-3">
      <h2 className="text-sm font-medium">Comments ({comments.length})</h2>
      {oldestFirst(comments).map((comment, index) => (
        <article key={`${comment.createdAt}-${index}`} className="rounded-lg border border-border bg-surface px-4 py-3">
          <div className="mb-1.5 flex items-center gap-2 text-xs">
            <span className="font-medium">{comment.author}</span>
            <time dateTime={comment.createdAt} title={formatDateTime(comment.createdAt)} className="text-faint-foreground">
              {formatAge(comment.createdAt, now)}
            </time>
            {comment.url ? (
              <a href={comment.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-accent hover:underline">
                Open comment
                <ExternalLink className="size-3" />
              </a>
            ) : null}
          </div>
          {comment.body.trim() === '' ? null : <Markdown text={comment.body} sourceUrl={comment.url || issueUrl} />}
        </article>
      ))}
    </section>
  );
}
