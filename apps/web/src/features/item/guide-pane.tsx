import type { UseQueryResult } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ReviewGuideView } from '@devyard/server/api/contract.ts';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState, ErrorText } from '../../components/ui/field.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { RESIZE_FILL } from '../../components/layout/resizable.tsx';
import { cn } from '../../lib/cn.ts';
import { formatCost, formatDuration } from '../../lib/format.ts';
import { blockLabel, CriticalityBadge, GroupBody, groupsOf } from './guide-group.tsx';
import type { GuideGroup } from './guide-group.tsx';
import { useChangesListPanel } from './changes-list-panel.ts';
import { isOutdated, OutdatedGuide, useGuideWriter } from './guide-notice.tsx';

const ROW = 'flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 text-left hover:bg-hover';

function runFacts(guide: ReviewGuideView): string {
  const took = guide.startedAt && guide.endedAt ? formatDuration(Date.parse(guide.endedAt) - Date.parse(guide.startedAt)) : '';
  const cost = guide.costUsd === null ? '' : formatCost(guide.costUsd);
  return [guide.agent, guide.model, cost, took].filter((part) => part !== '').join(' · ');
}

interface GuideStatusProps {
  itemKey: string;
  scope: string;
  guide: ReviewGuideView;
  onWrite: () => void;
  writing: boolean;
}

function GuideStatus({ itemKey, scope, guide, onWrite, writing }: GuideStatusProps) {
  const running = guide.state === 'running';
  if (isOutdated(guide)) {
    return <OutdatedGuide itemKey={itemKey} scope={scope} guide={guide} className="mb-2" />;
  }
  return (
    <div className="mb-2 flex flex-col gap-1.5 rounded-md bg-muted/50 px-2 py-1.5 text-[12px]">
      {running ? (
        <span className="flex items-center gap-1.5">
          <Spinner />
          The agent writes a new guide.
        </span>
      ) : null}
      {guide.state === 'failed' ? <span className="text-danger">The last guide failed: {guide.error}</span> : null}
      {guide.state === 'finished' ? <span className="text-muted-foreground">{runFacts(guide)}</span> : null}
      {guide.canGenerate && !running ? (
        <Button size="sm" className="self-start" disabled={writing} onClick={onWrite}>
          Write the guide again
        </Button>
      ) : null}
    </div>
  );
}

function Outline({ groups, index, onOpen }: { groups: GuideGroup[]; index: number; onOpen: (index: number, block: string | null) => void }) {
  return (
    <nav className="flex flex-col gap-2">
      {groups.map((group, groupIndex) => (
        <div key={group.key}>
          <button
            type="button"
            className={cn(ROW, 'min-h-7 text-[12px] font-medium', groupIndex === index && 'bg-hover')}
            onClick={() => onOpen(groupIndex, null)}
          >
            <span className="w-4 shrink-0 text-faint-foreground">{groupIndex + 1}</span>
            <span className="truncate">{group.title}</span>
          </button>
          {group.blocks.map((block) => (
            <button
              key={block.id}
              type="button"
              title={`${block.repository}/${block.path}`}
              className={cn(ROW, 'h-6 pl-6 text-[12px] text-muted-foreground')}
              onClick={() => onOpen(groupIndex, block.id)}
            >
              <span className="min-w-0 flex-1 truncate">{blockLabel(block)}</span>
              {block.criticality >= 4 ? <CriticalityBadge criticality={block.criticality} /> : null}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

function WriteFirstGuide({ guide, onWrite, writing, error }: { guide: ReviewGuideView; onWrite: () => void; writing: boolean; error: unknown }) {
  if (!guide.enabled) {
    return (
      <EmptyState icon={<Compass />} title="This team has no review guide">
        Turn it on with reviewGuide in the team.yaml of the team, and give the team a review-guide.md prompt.
      </EmptyState>
    );
  }
  if (guide.state === 'running') {
    return (
      <EmptyState icon={<Spinner className="size-5" />} title="The agent writes the guide">
        It splits the diff into blocks, describes each block and puts them in the order to read them.
      </EmptyState>
    );
  }
  return (
    <EmptyState icon={<Compass />} title={guide.state === 'failed' ? 'The guide failed' : 'No guide yet'}>
      <div className="flex flex-col items-center gap-3">
        <span>
          {guide.state === 'failed'
            ? guide.error
            : 'An agent splits the diff into blocks, describes each block and puts them in the order to read them: the main intent first, supporting changes and tests last.'}
        </span>
        {guide.canGenerate ? (
          <Button variant="primary" disabled={writing} onClick={onWrite}>
            Write the guide
          </Button>
        ) : (
          <span>Devyard runs in view-only mode, so no agent can write the guide.</span>
        )}
        <ErrorText error={error} />
      </div>
    </EmptyState>
  );
}

interface GuidePaneProps {
  itemKey: string;
  scope: string;
  guide: UseQueryResult<ReviewGuideView>;
  header: ReactNode;
}

export function GuidePane({ itemKey, scope, guide, header }: GuidePaneProps) {
  const writer = useGuideWriter(itemKey, scope);
  const listPanel = useChangesListPanel();
  const [opened, setOpened] = useState<{ index: number; block: string | null }>({ index: 0, block: null });
  const view = guide.data;
  const groups = view ? groupsOf(view) : [];
  const index = Math.min(opened.index, Math.max(0, groups.length - 1));

  return (
    <div className="flex h-full min-h-[480px] overflow-hidden rounded-lg border border-border">
      <div style={{ width: listPanel.width }} className="shrink-0 overflow-y-auto border-r border-border p-1.5">
        <div className="mb-2">{header}</div>
        {view && groups.length > 0 ? (
          <>
            <GuideStatus itemKey={itemKey} scope={scope} guide={view} onWrite={writer.write} writing={writer.writing} />
            <ErrorText error={writer.error} />
            <Outline groups={groups} index={index} onOpen={(next, block) => setOpened({ index: next, block })} />
          </>
        ) : null}
      </div>
      {listPanel.handle}
      <div {...RESIZE_FILL} className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {guide.isPending ? <p className="p-4 text-muted-foreground">Loading the guide</p> : null}
        {guide.isError ? <p className="p-4 text-danger">{guide.error.message}</p> : null}
        {view && groups.length === 0 ? <WriteFirstGuide guide={view} onWrite={writer.write} writing={writer.writing} error={writer.error} /> : null}
        {groups.length > 0 ? (
          <GroupBody groups={groups} index={index} focusedBlock={opened.block} onOpen={(next) => setOpened({ index: next, block: null })} />
        ) : null}
      </div>
    </div>
  );
}
