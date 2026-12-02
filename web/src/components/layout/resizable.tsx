import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

const KEY_STEP = 16;
const MIN_CONTENT_WIDTH = 400;
export const RESIZE_FILL = { 'data-resize-fill': '' };

function roomToGrow(): number {
  const contentWidths = [...document.querySelectorAll('[data-resize-fill]')].map((element) => element.getBoundingClientRect().width);
  return contentWidths.length === 0 ? Number.POSITIVE_INFINITY : Math.max(0, Math.min(...contentWidths) - MIN_CONTENT_WIDTH);
}

interface PanelSize {
  id: string;
  label: string;
  initial: number;
  min: number;
  max: number;
  edge: 'left' | 'right';
}

function storageKey(id: string): string {
  return `devyard.width.${id}`;
}

function clamp(width: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(width)));
}

function readWidth({ id, initial, min, max }: PanelSize): number {
  try {
    const stored = Number(localStorage.getItem(storageKey(id)));
    return stored > 0 ? clamp(stored, min, max) : initial;
  } catch {
    return initial;
  }
}

function writeWidth(id: string, width: number): void {
  try {
    localStorage.setItem(storageKey(id), String(width));
  } catch {
    return;
  }
}

export function useResizablePanel(size: PanelSize): { width: number; handle: ReactNode } {
  const { id, label, initial, min, max, edge } = size;
  const [width, setWidth] = useState(() => readWidth(size));
  const drag = useRef<{ startX: number; startWidth: number; widest: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const widestNow = () => Math.max(width, Math.min(max, width + roomToGrow()));

  const commit = (next: number, widest = max) => {
    const clamped = clamp(next, min, widest);
    setWidth(clamped);
    writeWidth(id, clamped);
  };

  const widthAt = (clientX: number, start: { startX: number; startWidth: number; widest: number }) =>
    clamp(start.startWidth + (edge === 'right' ? clientX - start.startX : start.startX - clientX), min, start.widest);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: width, widest: widestNow() };
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setWidth(widthAt(event.clientX, drag.current));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    commit(widthAt(event.clientX, drag.current));
    drag.current = null;
    setDragging(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const wider = edge === 'right' ? 'ArrowRight' : 'ArrowLeft';
    const narrower = edge === 'right' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key === wider) commit(width + KEY_STEP, widestNow());
    else if (event.key === narrower) commit(width - KEY_STEP);
    else return;
    event.preventDefault();
  };

  const handle = (
    <div className="relative z-20 w-0 shrink-0">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize the ${label}`}
        aria-valuenow={width}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={0}
        title="Drag to resize, double click to reset"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => commit(initial)}
        onKeyDown={onKeyDown}
        className={cn(
          'absolute inset-y-0 -left-[3px] w-1.5 cursor-col-resize touch-none select-none outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/60',
          dragging && 'bg-accent/60',
        )}
      />
    </div>
  );

  return { width, handle };
}
