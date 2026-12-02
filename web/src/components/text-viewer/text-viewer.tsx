import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { Check, Copy, Download, Maximize2, WrapText, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Tooltip } from '../ui/tooltip.tsx';
import { downloadText } from './text-actions.ts';
import { useWrapPreference } from './wrap-preference.ts';

export interface TextViewerProps {
  title: ReactNode;
  text: string | undefined;
  fileName: string;
  kind: string;
  extra?: ReactNode;
  wrapByDefault?: boolean;
  body?: (wrap: boolean) => ReactNode;
  status?: ReactNode;
}

const ICON_BUTTON =
  'flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground disabled:cursor-default disabled:opacity-40 [&_svg]:size-3.5';

function ToolButton({
  label,
  onClick,
  active,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip content={label} side="bottom">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        className={cn(ICON_BUTTON, active && 'bg-hover text-foreground')}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function PlainText({ text, wrap }: { text: string; wrap: boolean }) {
  return (
    <pre className={cn('min-w-fit p-4 font-mono text-[12px] leading-5', wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre')}>{text}</pre>
  );
}

function ViewerFrame({
  props,
  wrap,
  onToggleWrap,
  onFullScreen,
  onClose,
}: {
  props: TextViewerProps;
  wrap: boolean;
  onToggleWrap: () => void;
  onFullScreen?: () => void;
  onClose?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { title, text, fileName, extra, body, status } = props;
  const copy = () => {
    if (text === undefined) return;
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border px-3">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">{title}</span>
        {extra}
        <ToolButton label={wrap ? 'Do not wrap lines' : 'Wrap lines'} onClick={onToggleWrap} active={wrap}>
          <WrapText />
        </ToolButton>
        <ToolButton label={copied ? 'Copied' : 'Copy'} onClick={copy} disabled={text === undefined}>
          {copied ? <Check className="text-success" /> : <Copy />}
        </ToolButton>
        <ToolButton label="Download" onClick={() => text !== undefined && downloadText(text, fileName)} disabled={text === undefined}>
          <Download />
        </ToolButton>
        {onFullScreen ? (
          <ToolButton label="Full screen" onClick={onFullScreen}>
            <Maximize2 />
          </ToolButton>
        ) : null}
        {onClose ? (
          <ToolButton label="Close (Esc)" onClick={onClose}>
            <X />
          </ToolButton>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {status}
        {text !== undefined ? body ? body(wrap) : <PlainText text={text} wrap={wrap} /> : null}
      </div>
    </div>
  );
}

export function TextViewer(props: TextViewerProps) {
  const [wrap, toggleWrap] = useWrapPreference(props.kind, props.wrapByDefault ?? false);
  const [fullScreen, setFullScreen] = useState(false);

  return (
    <>
      <ViewerFrame props={props} wrap={wrap} onToggleWrap={toggleWrap} onFullScreen={() => setFullScreen(true)} />
      <BaseDialog.Root open={fullScreen} onOpenChange={setFullScreen}>
        <BaseDialog.Portal>
          <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-overlay" />
          <BaseDialog.Popup className="fixed inset-4 z-50 flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-panel outline-none">
            <BaseDialog.Title className="sr-only">{props.fileName}</BaseDialog.Title>
            <ViewerFrame props={props} wrap={wrap} onToggleWrap={toggleWrap} onClose={() => setFullScreen(false)} />
          </BaseDialog.Popup>
        </BaseDialog.Portal>
      </BaseDialog.Root>
    </>
  );
}
