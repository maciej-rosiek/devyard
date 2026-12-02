import { ChevronDown, ChevronRight, FileText, Folder } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ChangedFileView, ChangesView, GuideBlockView, ItemDetail, ReviewGuideView } from '@devyard/server/api/contract.ts';
import { useChanges, useReviewGuide } from '../../api/queries.ts';
import { EmptyState } from '../../components/ui/field.tsx';
import { Segmented } from '../../components/ui/tabs.tsx';
import { RESIZE_FILL } from '../../components/layout/resizable.tsx';
import { cn } from '../../lib/cn.ts';
import { changeTree, collapsedFolder, fileOrder } from './change-tree.ts';
import type { TreeFolder } from './change-tree.ts';
import { DiffViewer, FileViewer } from './file-viewer.tsx';
import { isOutdated, OutdatedGuide, OutdatedMark } from './guide-notice.tsx';
import { GuidePane } from './guide-pane.tsx';
import { ReviewPicker, SyncNotice } from './review-picker.tsx';
import { useStoredChoice } from './stored-choice.ts';
import { useChangesListPanel } from './changes-list-panel.ts';

export type FileSelection = { kind: 'change'; scope: string; repository: string; path: string } | { kind: 'file'; path: string };

const STATUS_TONES: Record<string, string> = { A: 'text-success', '?': 'text-success', D: 'text-danger', M: 'text-warning' };

const MODE_VALUES = [{ value: 'files' }, { value: 'guide' }] as const;

const SORTS = [
  { value: 'path', label: 'Path' },
  { value: 'importance', label: 'Importance' },
] as const;

const ROW = 'flex h-7 w-full cursor-pointer items-center gap-1.5 rounded px-1.5 text-left text-[12px] hover:bg-hover';

interface TreeProps {
  depth: number;
  scope: string;
  repository: string;
  selected: FileSelection | null;
  onSelect: (selection: FileSelection) => void;
}

function FolderNode({ folder, ...props }: TreeProps & { folder: TreeFolder }) {
  const [open, setOpen] = useState(true);
  const { label, folder: shown } = collapsedFolder(folder);
  return (
    <div>
      <button type="button" className={ROW} style={{ paddingLeft: props.depth * 12 + 6 }} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown className="size-3 text-faint-foreground" /> : <ChevronRight className="size-3 text-faint-foreground" />}
        <Folder className="size-3.5 text-faint-foreground" />
        <span className="truncate">{label}</span>
      </button>
      {open ? <FolderChildren {...props} folder={shown} depth={props.depth + 1} /> : null}
    </div>
  );
}

function FileRow({ file, name, depth, scope, repository, selected, onSelect }: TreeProps & { file: ChangedFileView; name: string }) {
  const active = selected?.kind === 'change' && selected.repository === repository && selected.path === file.path;
  return (
    <button
      type="button"
      className={cn(ROW, active && 'bg-hover font-medium')}
      style={{ paddingLeft: depth * 12 + 18 }}
      onClick={() => onSelect({ kind: 'change', scope, repository, path: file.path })}
    >
      <span className={cn('w-3 font-mono text-[10px] font-semibold', STATUS_TONES[file.status] ?? 'text-muted-foreground')}>{file.status}</span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="font-mono text-[10px] text-success">+{file.added}</span>
      <span className="font-mono text-[10px] text-danger">-{file.removed}</span>
    </button>
  );
}

function FolderChildren({ folder, ...props }: TreeProps & { folder: TreeFolder }) {
  return (
    <>
      {folder.children.map((child) =>
        child.kind === 'folder' ? (
          <FolderNode key={`folder-${child.name}`} {...props} folder={child} />
        ) : (
          <FileRow key={child.file.path} {...props} file={child.file} name={child.name} />
        ),
      )}
    </>
  );
}

function commonFolderOf(paths: string[]): string {
  const [first = '', ...rest] = paths;
  const folders = first.split('/').slice(0, -1);
  const shared = folders.filter((_, index) => rest.every((path) => path.startsWith(`${folders.slice(0, index + 1).join('/')}/`)));
  return shared.length === 0 ? '' : `${shared.join('/')}/`;
}

function ItemDocFiles({
  paths,
  selected,
  onSelect,
}: {
  paths: string[];
  selected: FileSelection | null;
  onSelect: (selection: FileSelection) => void;
}) {
  if (paths.length === 0) return null;
  const folderLength = commonFolderOf(paths).length;
  return (
    <div className="mt-3">
      <div className="px-1.5 pb-1 text-[11px] font-semibold text-muted-foreground uppercase">Item docs</div>
      {paths.map((path) => (
        <button
          key={path}
          type="button"
          className={cn(ROW, selected?.kind === 'file' && selected.path === path && 'bg-hover font-medium')}
          onClick={() => onSelect({ kind: 'file', path })}
        >
          <FileText className="size-3.5 text-faint-foreground" />
          <span className="truncate">{path.slice(folderLength)}</span>
        </button>
      ))}
    </div>
  );
}

function guideBlocks(guide: ReviewGuideView | undefined): GuideBlockView[] {
  if (!guide) return [];
  return [...guide.layers.flatMap((layer) => layer.blocks), ...guide.minor, ...guide.tests, ...guide.unguided];
}

function changeAt(checkouts: ChangesView['checkouts'], repositories: string[], path: string, scope: string): FileSelection | null {
  for (const checkout of checkouts) {
    const prefix = repositories.includes(checkout.repository) ? `repos/${checkout.repository}/` : '';
    const file = path.startsWith(prefix) ? checkout.files.find((candidate) => candidate.path === path.slice(prefix.length)) : undefined;
    if (file) return { kind: 'change', scope, repository: checkout.repository, path: file.path };
  }
  return null;
}

interface ChangesTabProps {
  item: ItemDetail;
  selected: FileSelection | null;
  onSelect: (selection: FileSelection) => void;
  picked: string;
  onPick: (scope: string) => void;
}

export function ChangesTab({ item, selected, onSelect, picked, onPick }: ChangesTabProps) {
  const [mode, setMode] = useStoredChoice('changes-mode', MODE_VALUES, 'files');
  const [sort, setSort] = useStoredChoice('changes-sort', SORTS, 'path');
  const listPanel = useChangesListPanel();
  const changes = useChanges(item.key, picked);
  const scope = changes.data?.scope ?? '';
  const scopes = changes.data?.scopes ?? [];
  const current = scopes.find((candidate) => candidate.id === scope);
  const guide = useReviewGuide(item.key, scope);
  const checkouts = changes.data?.checkouts ?? [];
  const itemDocFiles = item.itemDocFiles ?? [];
  const blocks = guideBlocks(guide.data);
  const trees = checkouts.map((checkout) => ({
    ...checkout,
    tree: changeTree(checkout.files, (path) => blocks.filter((block) => block.repository === checkout.repository && block.path === path), sort),
  }));
  const firstChange = trees.find((checkout) => checkout.files.length > 0);
  const firstFile = firstChange ? fileOrder(firstChange.tree)[0] : undefined;
  const linkedChange = selected?.kind === 'file' ? changeAt(checkouts, item.repositories, selected.path, scope) : null;
  const inScope = selected?.kind === 'file' || (selected?.kind === 'change' && selected.scope === scope);
  const shown: FileSelection | null =
    linkedChange ??
    (selected && inScope
      ? selected
      : firstChange && firstFile
        ? { kind: 'change', scope, repository: firstChange.repository, path: firstFile.path }
        : null);

  if (checkouts.length === 0 && itemDocFiles.length === 0 && scopes.length < 2 && selected === null) {
    return (
      <EmptyState title={changes.isPending ? 'Loading the changes' : 'No change yet'}>
        The worktree has no change against the default branch.
      </EmptyState>
    );
  }

  const modes: { value: (typeof MODE_VALUES)[number]['value']; label: ReactNode }[] = [
    { value: 'files', label: 'Files' },
    {
      value: 'guide',
      label: (
        <>
          Guide
          {isOutdated(guide.data) ? <OutdatedMark /> : null}
        </>
      ),
    },
  ];
  const header = (
    <>
      <ReviewPicker scopes={scopes} selected={scope} onSelect={onPick} />
      {current ? <SyncNotice itemKey={item.key} scope={current} className="mb-2" /> : null}
      <div className="mb-2 flex items-center justify-between gap-2">
        <Segmented value={mode} options={modes} onChange={setMode} />
        {mode === 'files' ? <Segmented value={sort} options={SORTS} onChange={setSort} /> : null}
      </div>
    </>
  );

  if (mode === 'guide') {
    return <GuidePane key={scope} itemKey={item.key} scope={scope} guide={guide} header={header} />;
  }

  return (
    <div className="flex h-full min-h-[480px] overflow-hidden rounded-lg border border-border">
      <div style={{ width: listPanel.width }} className="shrink-0 overflow-y-auto border-r border-border p-1.5">
        {header}
        {guide.data ? <OutdatedGuide itemKey={item.key} scope={scope} guide={guide.data} className="mb-2" /> : null}
        {trees.map((checkout) => (
          <div key={checkout.repository} className="mb-2">
            <div className="flex items-center justify-between px-1.5 pb-1 text-[11px] font-semibold text-muted-foreground uppercase">
              <span className="truncate">{checkout.repository}</span>
              <span className="font-normal normal-case">vs {checkout.base.slice(0, 8)}</span>
            </div>
            <FolderChildren folder={checkout.tree} depth={0} scope={scope} repository={checkout.repository} selected={shown} onSelect={onSelect} />
          </div>
        ))}
        {checkouts.length === 0 ? <p className="px-1.5 text-[12px] text-muted-foreground">This review has no change.</p> : null}
        <ItemDocFiles paths={itemDocFiles} selected={shown} onSelect={onSelect} />
      </div>
      {listPanel.handle}
      <div {...RESIZE_FILL} className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {shown?.kind === 'change' ? <DiffViewer itemKey={item.key} scope={shown.scope} repository={shown.repository} path={shown.path} /> : null}
        {shown?.kind === 'file' ? <FileViewer itemKey={item.key} path={shown.path} /> : null}
      </div>
    </div>
  );
}
