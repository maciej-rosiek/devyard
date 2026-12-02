import { Link } from '@tanstack/react-router';
import { Archive } from 'lucide-react';
import { useBoard, useTeamMutation, useTeamRef } from '../../api/queries.ts';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState, ErrorText } from '../../components/ui/field.tsx';
import { formatCost, formatDate } from '../../lib/format.ts';

export function ArchivePage() {
  const board = useBoard();
  const team = useTeamRef();
  const restore = useTeamMutation('restore');
  const archived = (board.data?.items ?? [])
    .flatMap((card) => (card.archived ? [{ card, archived: card.archived }] : []))
    .sort((left, right) => Date.parse(right.archived.at) - Date.parse(left.archived.at));

  return (
    <>
      <PageHeader title="Archive">
        <span className="text-xs text-muted-foreground">{archived.length} items</span>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {board.data && archived.length === 0 ? (
          <EmptyState icon={<Archive />} title="The archive is empty">
            Settle or drop an item on its page to move it here.
          </EmptyState>
        ) : null}
        <ul className="mx-auto max-w-5xl px-5 py-4">
          {archived.map(({ card, archived: entry }) => (
            <li key={card.key} className="flex items-center gap-4 border-b border-border py-3">
              <span className="w-24 shrink-0 font-mono text-xs text-muted-foreground">{card.key}</span>
              <div className="min-w-0 flex-1">
                <Link
                  to="/$org/$team/items/$key"
                  params={{ org: team.organization, team: team.team, key: card.key }}
                  className="block truncate font-medium hover:underline"
                >
                  {card.title}
                </Link>
                <div className="truncate text-xs text-muted-foreground">
                  {formatDate(entry.at)} from {entry.phase}
                  {entry.note ? ` · ${entry.note}` : ''}
                </div>
              </div>
              <Badge tone={entry.kind === 'settled' ? 'success' : 'neutral'}>{entry.kind === 'settled' ? 'Settled' : 'Dropped'}</Badge>
              <span className="w-16 text-right text-xs text-muted-foreground tabular-nums">{formatCost(card.costUsd)}</span>
              <Button size="sm" disabled={restore.isPending} onClick={() => restore.mutate({ params: { key: card.key }, body: {} })}>
                Restore
              </Button>
            </li>
          ))}
        </ul>
        <ErrorText error={restore.error} />
      </div>
    </>
  );
}
