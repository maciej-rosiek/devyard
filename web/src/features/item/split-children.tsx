import { Link } from '@tanstack/react-router';
import { CircleCheck, GitFork, Split } from 'lucide-react';
import type { ItemDetail } from '../../../../src/api/contract.ts';
import { useTeamRef } from '../../api/queries.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { plural } from '../../lib/format.ts';

export function SplitChildren({ item }: { item: ItemDetail }) {
  const team = useTeamRef();
  const finished = item.splitInto.filter((child) => child.finished).length;
  const total = item.splitInto.length;
  return (
    <section className="rounded-xl border border-border p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-semibold">
          <Split className="size-4 text-muted-foreground" />
          Split into {plural(total, 'item', 'items')}
        </h2>
        <span className="text-xs text-muted-foreground">
          {finished === total ? 'All are finished.' : `${finished} of ${total} finished. Devyard moves this item to done when all are finished.`}
        </span>
      </div>
      <ul className="flex flex-col">
        {item.splitInto.map((child) => (
          <li key={child.key}>
            <Link
              to="/$org/$team/items/$key"
              params={{ org: team.organization, team: team.team, key: child.key }}
              className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover"
            >
              <span className="w-24 shrink-0 font-mono text-xs text-muted-foreground">{child.key}</span>
              <span className="min-w-0 flex-1 truncate">{child.title}</span>
              {child.finished ? (
                <Badge tone="success">
                  <CircleCheck />
                  {child.phaseTitle}
                </Badge>
              ) : (
                <Badge tone="neutral">{child.phaseTitle}</Badge>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SplitFromLink({ parent }: { parent: NonNullable<ItemDetail['splitFrom']> }) {
  const team = useTeamRef();
  return (
    <Link
      to="/$org/$team/items/$key"
      params={{ org: team.organization, team: team.team, key: parent.key }}
      title={parent.title}
      className="ml-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-accent"
    >
      <GitFork className="size-3" />
      Split from <span className="font-mono">{parent.key}</span>
    </Link>
  );
}
