import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';

export interface ViewedMedia {
  name: string;
  url: string;
  kind: 'image' | 'video';
}

interface MediaViewerProps {
  media: ViewedMedia[];
  shown: number | null;
  onShow: (index: number | null) => void;
  captionOf: (name: string) => string;
}

function ViewedVideo({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p className="text-xs text-muted-foreground">The video did not load.</p>;
  return <video controls autoPlay src={url} onError={() => setFailed(true)} className="h-full w-full rounded-md bg-black object-contain" />;
}

export function MediaViewer({ media, shown, onShow, captionOf }: MediaViewerProps) {
  const current = shown === null ? undefined : media[shown];
  const hasPrevious = shown !== null && shown > 0;
  const hasNext = shown !== null && shown < media.length - 1;

  useEffect(() => {
    if (shown === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && shown > 0) onShow(shown - 1);
      else if (event.key === 'ArrowRight' && shown < media.length - 1) onShow(shown + 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown, media.length, onShow]);

  return (
    <Dialog
      open={current !== undefined}
      onOpenChange={(open) => onShow(open ? shown : null)}
      title={current ? captionOf(current.name) : ''}
      className="top-[5vh] h-[90vh] max-h-[90vh] w-[1400px]"
      footer={
        current && shown !== null ? (
          <div className="flex w-full items-center justify-between gap-3">
            <Button size="sm" disabled={!hasPrevious} onClick={() => onShow(shown - 1)} title="Previous (left arrow)">
              <ChevronLeft />
              Previous
            </Button>
            <span className="flex min-w-0 items-center gap-3 text-xs">
              <span className="shrink-0 text-muted-foreground">
                {shown + 1} of {media.length}
              </span>
              <a href={current.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 text-accent hover:underline">
                <span className="truncate">{current.name}</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
            </span>
            <Button size="sm" disabled={!hasNext} onClick={() => onShow(shown + 1)} title="Next (right arrow)">
              Next
              <ChevronRight />
            </Button>
          </div>
        ) : null
      }
    >
      {current ? (
        <div className="flex h-full items-center justify-center rounded-md bg-muted">
          {current.kind === 'video' ? (
            <ViewedVideo key={current.url} url={current.url} />
          ) : (
            <img src={current.url} alt={captionOf(current.name)} className="max-h-full max-w-full rounded-md border border-border object-contain" />
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
