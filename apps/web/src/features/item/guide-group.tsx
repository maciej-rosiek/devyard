import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { GuideBlockView, ReviewGuideView } from '@devyard/server/api/contract.ts';
import { DiffText } from '../../components/text-viewer/diff-text.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import type { BadgeTone } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';

export interface GuideGroup {
  key: string;
  title: string;
  summary: string;
  blocks: GuideBlockView[];
}

const CRITICALITY: Record<number, { label: string; tone: BadgeTone }> = {
  5: { label: 'critical', tone: 'danger' },
  4: { label: 'high', tone: 'warning' },
  3: { label: 'medium', tone: 'accent' },
  2: { label: 'low', tone: 'neutral' },
  1: { label: 'trivial', tone: 'outline' },
};

const BLOCK_MARGIN_PX = 12;

const STATUS_NAMES: Record<string, string> = { A: 'added', '?': 'added', D: 'deleted', M: 'modified' };

export function groupsOf(guide: ReviewGuideView): GuideGroup[] {
  const layers = guide.layers.map((layer, index) => ({ key: `layer-${index}`, ...layer }));
  const extras: GuideGroup[] = [
    {
      key: 'minor',
      title: 'Minor changes',
      summary: 'Imports, formatting, translations, docs and other edits that change no behavior.',
      blocks: guide.minor,
    },
    { key: 'tests', title: 'Tests', summary: 'The tests of the change.', blocks: guide.tests },
    {
      key: 'unguided',
      title: 'Changed since the guide',
      summary: 'Hunks the guide does not cover yet. Write the guide again to place them.',
      blocks: guide.unguided,
    },
  ];
  return [...layers, ...extras.filter((group) => group.blocks.length > 0)];
}

export function blockLabel(block: GuideBlockView): string {
  return block.title || (block.path.split('/').pop() ?? block.path);
}

export function CriticalityBadge({ criticality }: { criticality: number }) {
  const shown = CRITICALITY[criticality];
  return shown ? <Badge tone={shown.tone}>{shown.label}</Badge> : null;
}

function BlockCard({ block }: { block: GuideBlockView }) {
  return (
    <section id={`guide-block-${block.id}`} className="overflow-hidden rounded-lg border border-border">
      <header className="flex flex-col gap-1 border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <span className="min-w-0 truncate">
            {block.repository}/{block.path}
          </span>
          <span className="shrink-0">{STATUS_NAMES[block.status] ?? block.status}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-medium">{blockLabel(block)}</span>
          <CriticalityBadge criticality={block.criticality} />
        </div>
        {block.description ? <p className="text-muted-foreground">{block.description}</p> : null}
      </header>
      <div className="overflow-x-auto">
        {block.hunks.length > 0 ? (
          <DiffText text={block.hunks.join('\n')} wrap={false} />
        ) : (
          <p className="p-3 text-muted-foreground">No text diff.</p>
        )}
      </div>
    </section>
  );
}

interface GroupBodyProps {
  groups: GuideGroup[];
  index: number;
  focusedBlock: string | null;
  onOpen: (index: number) => void;
}

export function GroupBody({ groups, index, focusedBlock, onOpen }: GroupBodyProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const group = groups[index];
  const previous = groups[index - 1];
  const next = groups[index + 1];

  useEffect(() => {
    const target = focusedBlock ? document.getElementById(`guide-block-${focusedBlock}`) : null;
    scroller.current?.scrollTo({ top: target ? target.offsetTop - BLOCK_MARGIN_PX : 0 });
  }, [index, focusedBlock]);

  if (!group) return null;
  return (
    <div ref={scroller} className="relative min-w-0 flex-1 overflow-y-auto p-4">
      <div className="mb-4">
        <div className="text-[11px] font-semibold text-muted-foreground uppercase">
          {index + 1} of {groups.length}
        </div>
        <h2 className="text-base font-semibold">{group.title}</h2>
        {group.summary ? <p className="text-muted-foreground">{group.summary}</p> : null}
      </div>
      <div className="flex flex-col gap-4">
        {group.blocks.map((block) => (
          <BlockCard key={block.id} block={block} />
        ))}
      </div>
      <div className="mt-6 flex justify-between gap-2">
        {previous ? (
          <Button size="sm" onClick={() => onOpen(index - 1)}>
            <ArrowLeft />
            {previous.title}
          </Button>
        ) : (
          <span />
        )}
        {next ? (
          <Button size="sm" onClick={() => onOpen(index + 1)}>
            {next.title}
            <ArrowRight />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
