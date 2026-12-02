import { ExternalLink, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import type { ItemDetail } from '@devyard/server/api/contract.ts';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { Select } from '../../components/ui/select.tsx';

const MOCK_SANDBOX = 'allow-scripts allow-popups allow-forms';

function MockFrame({ url, title, className }: { url: string; title: string; className: string }) {
  return <iframe src={url} title={title} sandbox={MOCK_SANDBOX} className={className} />;
}

export function MockBoards({ boards }: { boards: ItemDetail['mockBoards'] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const board = boards.find((candidate) => candidate.url === chosen) ?? boards[0];
  if (!board) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Design mocks</span>
        {boards.length > 1 ? (
          <Select
            value={board.url}
            onChange={setChosen}
            ariaLabel="Design mocks"
            options={boards.map((candidate) => ({ value: candidate.url, label: candidate.name }))}
          />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">{board.name}</span>
        )}
        <span className="grow" />
        <Button size="sm" variant="ghost" onClick={() => setFullScreen(true)}>
          <Maximize2 />
          Full screen
        </Button>
        <a href={board.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
          Open in a new tab
          <ExternalLink className="size-3" />
        </a>
      </div>
      <MockFrame url={board.url} title={board.name} className="h-[560px] w-full rounded-lg border border-border bg-white" />
      <Dialog open={fullScreen} onOpenChange={setFullScreen} title={board.name} className="top-[2vh] h-[96vh] max-h-[96vh] w-[96vw] max-w-[96vw]">
        <MockFrame url={board.url} title={board.name} className="h-full w-full rounded-lg border border-border bg-white" />
      </Dialog>
    </div>
  );
}
