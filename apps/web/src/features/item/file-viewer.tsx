import { useState } from 'react';
import { useDiff, useItem, useItemFile } from '../../api/queries.ts';
import { useItemLinks } from '../../components/item-markdown.tsx';
import { baseName } from '../../components/text-viewer/text-actions.ts';
import { DiffText } from '../../components/text-viewer/diff-text.tsx';
import { TextViewer } from '../../components/text-viewer/text-viewer.tsx';
import { Segmented } from '../../components/ui/tabs.tsx';
import { Markdown } from '../../lib/markdown.tsx';
import { cn } from '../../lib/cn.ts';

const VIEW_MODES = [
  { value: 'rendered', label: 'Rendered' },
  { value: 'source', label: 'Source' },
] as const;

function Status({ text, tone }: { text: string; tone?: 'danger' }) {
  return <p className={cn('p-4', tone === 'danger' ? 'text-danger' : 'text-muted-foreground')}>{text}</p>;
}

export function DiffViewer({ itemKey, scope, repository, path }: { itemKey: string; scope: string; repository: string; path: string }) {
  const diff = useDiff(itemKey, scope, repository, path);
  const empty = diff.data !== undefined && diff.data.trim() === '';
  return (
    <TextViewer
      title={`${repository}/${path}`}
      text={empty ? undefined : diff.data}
      fileName={`${baseName(path)}.diff`}
      kind="diff"
      status={
        diff.isPending ? (
          <Status text="Loading the diff" />
        ) : diff.isError ? (
          <Status text={diff.error.message} tone="danger" />
        ) : empty ? (
          <Status text="No difference." />
        ) : null
      }
      body={(wrap) => (diff.data === undefined ? null : <DiffText text={diff.data} wrap={wrap} />)}
    />
  );
}

export function FileViewer({ itemKey, path }: { itemKey: string; path: string }) {
  const file = useItemFile(itemKey, path);
  const links = useItemLinks(useItem(itemKey).data, path);
  const [mode, setMode] = useState<'rendered' | 'source'>('rendered');
  const isMarkdown = path.endsWith('.md');
  const rendered = isMarkdown && mode === 'rendered';

  return (
    <TextViewer
      title={path}
      text={file.data}
      fileName={baseName(path)}
      kind={path.endsWith('.log') ? 'log' : 'file'}
      wrapByDefault={!path.endsWith('.log')}
      extra={isMarkdown ? <Segmented value={mode} options={VIEW_MODES} onChange={setMode} className="mr-1" /> : null}
      status={file.isPending ? <Status text="Loading the file" /> : file.isError ? <Status text={file.error.message} tone="danger" /> : null}
      body={rendered ? () => (file.data === undefined ? null : <Markdown text={file.data} className="p-4" links={links} />) : undefined}
    />
  );
}
