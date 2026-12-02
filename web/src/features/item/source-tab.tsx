import { ExternalLink } from 'lucide-react';
import type { ItemDetail } from '../../../../src/api/contract.ts';
import { useSourceStatuses, useTeamMutation } from '../../api/queries.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { Select } from '../../components/ui/select.tsx';
import { SourceComments } from '../../components/source-comments.tsx';
import { Markdown } from '../../lib/markdown.tsx';

function SourceStatus({ item, status }: { item: ItemDetail; status: string }) {
  const statuses = useSourceStatuses(item.key, item.source !== null).data?.statuses ?? [];
  const pick = useTeamMutation('sourceStatus');
  if (statuses.length === 0) {
    return status ? <Badge>{status}</Badge> : null;
  }
  const options = [...(statuses.includes(status) || status === '' ? [] : [status]), ...statuses].map((value) => ({ value, label: value }));
  return (
    <Select
      value={status}
      options={options}
      placeholder="No status"
      ariaLabel="Status in the source"
      className="h-7 min-w-32"
      onChange={(next) => {
        if (next !== status) pick.mutate({ params: { key: item.key }, body: { status: next } });
      }}
    />
  );
}

export function SourceTab({ item }: { item: ItemDetail }) {
  return (
    <div className="flex flex-col gap-4">
      {item.source ? (
        <div className="flex items-center gap-2 text-xs">
          <Badge tone="outline">{item.source.name}</Badge>
          <span className="font-mono">{item.source.externalId}</span>
          <SourceStatus item={item} status={item.source.status} />
          {item.source.url ? (
            <a href={item.source.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-accent hover:underline">
              Open in {item.source.name}
              <ExternalLink className="size-3" />
            </a>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">The item started on the page; it has no source issue.</p>
      )}
      {item.description.trim() === '' ? (
        <p className="text-muted-foreground">The issue has no description.</p>
      ) : (
        <Markdown text={item.description} sourceUrl={item.source?.url ?? ''} />
      )}
      {item.source ? <SourceComments comments={item.source.comments} issueUrl={item.source.url} /> : null}
    </div>
  );
}
