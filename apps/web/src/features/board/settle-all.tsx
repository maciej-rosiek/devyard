import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { ItemDetail, SourceUpdatePreview } from '@devyard/server/api/contract.ts';
import type { SourceUpdateAnswer } from '@devyard/server/domain/work.ts';
import { useItemFetcher, useTeamMutation } from '../../api/queries.ts';
import { SourceUpdateConfirm } from '../../components/source-update-confirm.tsx';
import type { SourceUpdateAsk } from '../../components/source-update-confirm.tsx';
import { Button } from '../../components/ui/button.tsx';
import { plural } from '../../lib/format.ts';
import { sourceUpdateChanges } from '../../lib/source-update-text.ts';
import type { BoardColumn } from './columns.ts';

interface AskingItem {
  key: string;
  preview: SourceUpdatePreview;
}

function askingItems(items: ItemDetail[]): AskingItem[] {
  return items.flatMap((item) => (item.sourceUpdatePreviews.settled ? [{ key: item.key, preview: item.sourceUpdatePreviews.settled }] : []));
}

function settleAsk(column: BoardColumn, asking: AskingItem[]): SourceUpdateAsk {
  const sourceNames = new Set(asking.map((entry) => entry.preview.sourceName));
  const [onlySource] = sourceNames;
  return {
    title: `Settle ${plural(column.cards.length, 'item', 'items')}`,
    subject: `Every item in ${column.title}: done or merged, nothing more to do.`,
    question: `Also update the source ${asking.length === 1 ? 'issue of 1 item' : `issues of ${asking.length} items`}?`,
    actionLabel: 'Settle all',
    updateTarget: sourceNames.size === 1 && onlySource ? onlySource : 'the issues',
    details: (
      <ul className="flex flex-col gap-0.5 pl-5.5 text-[13px]">
        {asking.map((entry) => (
          <li key={entry.key}>
            <span className="mr-1.5 font-mono text-xs text-muted-foreground">{entry.key}</span>
            {sourceUpdateChanges(entry.preview)} in {entry.preview.sourceName}
          </li>
        ))}
      </ul>
    ),
  };
}

export function SettleAll({ column }: { column: BoardColumn }) {
  const archive = useTeamMutation('archive');
  const fetchItem = useItemFetcher();
  const [asking, setAsking] = useState<AskingItem[] | null>(null);
  const settle = useMutation({
    mutationFn: async ({ asked, answer }: { asked: AskingItem[]; answer?: SourceUpdateAnswer }) => {
      const askedKeys = new Set(asked.map((entry) => entry.key));
      for (const card of column.cards) {
        await archive.mutateAsync({
          params: { key: card.key },
          body: { kind: 'settled', note: '', sourceUpdate: askedKeys.has(card.key) ? answer : undefined },
        });
      }
    },
    onSuccess: () => setAsking(null),
  });
  const check = useMutation({
    mutationFn: () => Promise.all(column.cards.map((card) => fetchItem(card.key))),
    onSuccess: (items) => {
      const asked = askingItems(items);
      if (asked.length === 0) settle.mutate({ asked });
      else {
        settle.reset();
        setAsking(asked);
      }
    },
  });
  if (column.lane !== 'done' || column.cards.length === 0) return null;
  return (
    <>
      <Button size="sm" variant="ghost" disabled={check.isPending || settle.isPending} onClick={() => check.mutate()}>
        Settle all
      </Button>
      <SourceUpdateConfirm
        ask={asking ? settleAsk(column, asking) : null}
        pending={settle.isPending}
        error={settle.error}
        onAnswer={(answer) => asking && settle.mutate({ asked: asking, answer })}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
