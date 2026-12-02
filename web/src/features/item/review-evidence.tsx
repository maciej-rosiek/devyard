import { ExternalLink, GitPullRequest, Play } from 'lucide-react';
import { useState } from 'react';
import type { ItemDetail, ReviewScopeView } from '../../../../src/api/contract.ts';
import { useChanges } from '../../api/queries.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { SectionTitle } from '../../components/ui/field.tsx';
import { plural } from '../../lib/format.ts';
import { useGuideWriter } from './guide-notice.tsx';
import { MediaViewer } from './media-viewer.tsx';

function captionOf(name: string): string {
  return name.replace(/\.[a-z0-9]+$/i, '').replace(/-/g, ' ');
}

export function PullRequests({ item, onOpenChanges }: { item: ItemDetail; onOpenChanges: (scope?: string) => void }) {
  const changes = useChanges(item.key);
  const scopes = changes.data?.scopes ?? [];
  const opened = item.links.filter((link) => link.pullRequestUrl !== '');
  return (
    <section>
      <SectionTitle>Pull requests</SectionTitle>
      {opened.length === 0 ? (
        <p className="text-xs text-muted-foreground">No pull request yet. The change is only in the worktree of the item.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {opened.map((link) => {
            const scope = scopes.find((candidate) => candidate.kind === 'pull-request' && candidate.url === link.pullRequestUrl);
            const body = (
              <>
                <GitPullRequest className="mt-0.5 size-4 shrink-0 text-success" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted-foreground">
                    {link.repository} {link.pullRequestLabel}
                  </span>
                  <span className="block truncate font-medium">{link.pullRequestTitle || link.pullRequestUrl}</span>
                </span>
              </>
            );
            return (
              <div key={link.pullRequestUrl} className="flex items-start rounded-lg border border-border hover:bg-hover">
                {scope ? (
                  <button
                    type="button"
                    title="Open the changes of this pull request"
                    onClick={() => onOpenChanges(scope.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 px-3 py-2 text-left"
                  >
                    {body}
                  </button>
                ) : (
                  <a href={link.pullRequestUrl} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2">
                    {body}
                  </a>
                )}
                {scope ? (
                  <a
                    href={link.pullRequestUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${link.repository} ${link.pullRequestLabel} on the code host`}
                    title="Open on the code host"
                    className="m-1.5 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface hover:text-foreground"
                  >
                    <ExternalLink className="size-3.5" />
                  </a>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ScopeRow({ itemKey, scope, onOpenChanges }: { itemKey: string; scope: ReviewScopeView; onOpenChanges: (scope?: string) => void }) {
  const writer = useGuideWriter(itemKey, scope.id);
  const behind = scope.sync?.state === 'behind' ? scope.sync.behind : 0;
  return (
    <li className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onOpenChanges(scope.id)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-2 py-1 text-left hover:bg-hover"
      >
        <span className="shrink-0 font-medium">{scope.label}</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{scope.title}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{plural(scope.files, 'file', 'files')}</span>
        <span className="shrink-0 font-mono text-xs text-success">+{scope.added}</span>
        <span className="shrink-0 font-mono text-xs text-danger">-{scope.removed}</span>
      </button>
      {behind > 0 ? <Badge tone="warning">{plural(behind, 'commit', 'commits')} not in the worktree</Badge> : null}
      {scope.sync?.state === 'diverged' ? <Badge tone="danger">diverged from the worktree</Badge> : null}
      {scope.guide.outdated ? (
        <Button size="sm" disabled={writer.writing} onClick={writer.write}>
          Update the guide
        </Button>
      ) : null}
    </li>
  );
}

export function ChangesSummary({ item, onOpenChanges }: { item: ItemDetail; onOpenChanges: (scope?: string) => void }) {
  const changes = useChanges(item.key);
  const all = changes.data?.scopes ?? [];
  const scopes = all.length > 1 ? all.filter((scope) => scope.kind !== 'all') : all;
  if (scopes.every((scope) => scope.files === 0)) return null;
  return (
    <section>
      <SectionTitle>Changes</SectionTitle>
      <ul className="flex flex-col gap-1">
        {scopes.map((scope) => (
          <ScopeRow key={scope.id} itemKey={item.key} scope={scope} onOpenChanges={onOpenChanges} />
        ))}
      </ul>
    </section>
  );
}

function VideoThumbnail({ name, url, onOpen }: { name: string; url: string; onOpen: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <button type="button" onClick={onOpen} className="group cursor-zoom-in text-left">
      <span className="relative block aspect-[16/10] w-full overflow-hidden rounded-md border border-border bg-black transition-colors group-hover:border-border-strong">
        {failed ? (
          <span className="flex h-full items-center justify-center text-xs text-white/70">The video did not load.</span>
        ) : (
          <video
            muted
            preload="metadata"
            src={`${url}#t=0.1`}
            onError={() => setFailed(true)}
            className="pointer-events-none h-full w-full object-cover"
          />
        )}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-black/60 text-white transition-transform group-hover:scale-110">
            <Play className="size-4 fill-current" />
          </span>
        </span>
      </span>
      <span className="mt-1 line-clamp-2 block text-[11px] text-muted-foreground">{name}</span>
    </button>
  );
}

export function Evidence({ item }: { item: ItemDetail }) {
  const images = item.evidence.filter((file) => file.kind === 'image');
  const videos = item.evidence.filter((file) => file.kind === 'video');
  const media = [...videos, ...images];
  const [shown, setShown] = useState<number | null>(null);

  if (item.evidence.length === 0) {
    return <p className="text-xs text-muted-foreground">The build recorded no screenshots or video. The message says why.</p>;
  }
  return (
    <>
      {videos.length > 0 ? (
        <section>
          <SectionTitle>{videos.length > 1 ? `Videos (${videos.length})` : 'Video'}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {videos.map((video, index) => (
              <VideoThumbnail key={video.url} name={video.name} url={video.url} onOpen={() => setShown(index)} />
            ))}
          </div>
        </section>
      ) : null}
      {images.length > 0 ? (
        <section>
          <SectionTitle>Screenshots ({images.length})</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {images.map((image, index) => (
              <button key={image.url} type="button" onClick={() => setShown(videos.length + index)} className="group cursor-zoom-in text-left">
                <img
                  src={image.url}
                  alt={captionOf(image.name)}
                  loading="lazy"
                  className="aspect-[16/10] w-full rounded-md border border-border object-cover transition-colors group-hover:border-border-strong"
                />
                <span className="mt-1 line-clamp-2 block text-[11px] text-muted-foreground">{captionOf(image.name)}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <MediaViewer media={media} shown={shown} onShow={setShown} captionOf={captionOf} />
    </>
  );
}
