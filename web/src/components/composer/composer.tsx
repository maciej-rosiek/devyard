import { File as FileIcon, Paperclip, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { formatBytes } from '../../lib/format.ts';
import { TextArea } from '../ui/field.tsx';
import { Spinner } from '../ui/spinner.tsx';
import type { Attachments, StagedFile } from './use-attachments.ts';
import { namedPaste } from './use-attachments.ts';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: Attachments;
  placeholder?: string;
  rows?: number;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  actions?: ReactNode;
  className?: string;
}

export function Composer({ value, onChange, attachments, placeholder, rows = 3, onKeyDown, actions, className }: ComposerProps) {
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...event.clipboardData.files];
    if (files.length === 0) return;
    if (event.clipboardData.getData('text/plain') === '') event.preventDefault();
    attachments.add(files.map(namedPaste));
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) attachments.add(files);
  };

  return (
    <div
      className={cn('rounded-lg border border-border bg-surface transition-colors', dragging && 'border-accent bg-accent-soft/40', className)}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <TextArea
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
      />
      {attachments.files.length > 0 ? (
        <div className="flex flex-wrap gap-2 px-3 pb-2">
          {attachments.files.map((file) => (
            <StagedChip key={file.key} file={file} onRemove={() => attachments.remove(file.key)} />
          ))}
        </div>
      ) : null}
      <div className="flex items-center gap-2 border-t border-border px-2 py-1.5">
        <button
          type="button"
          onClick={() => picker.current?.click()}
          className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-hover hover:text-foreground"
          title="Attach files. You can also paste a screenshot or drop files here."
        >
          <Paperclip className="size-3.5" />
          Attach
        </button>
        <span className="hidden text-xs text-faint-foreground sm:inline">or paste and drop files</span>
        <input
          ref={picker}
          type="file"
          multiple
          className="hidden"
          aria-label="Attach files"
          onChange={(event) => {
            attachments.add([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
    </div>
  );
}

function StagedChip({ file, onRemove }: { file: StagedFile; onRemove: () => void }) {
  return (
    <div
      className={cn(
        'flex max-w-64 items-center gap-2 rounded-md border border-border bg-muted/50 py-1 pr-1 pl-1.5 text-xs',
        file.state === 'failed' && 'border-danger/40 bg-danger-soft',
      )}
      title={file.error || file.name}
    >
      {file.preview ? (
        <img src={file.preview} alt="" className="size-8 shrink-0 rounded object-cover" />
      ) : (
        <FileIcon className="size-4 shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0">
        <div className="truncate font-medium">{file.name}</div>
        <div className={cn('text-[11px]', file.state === 'failed' ? 'text-danger' : 'text-muted-foreground')}>
          {file.state === 'failed' ? file.error : formatBytes(file.size)}
        </div>
      </div>
      {file.state === 'uploading' ? <Spinner /> : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
        className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-hover hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
