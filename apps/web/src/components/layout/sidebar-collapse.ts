import { useEffect, useState, useSyncExternalStore } from 'react';

const SIDEBAR_COLLAPSED_KEY = 'devyard.sidebarCollapsed';
export const SIDEBAR_SHORTCUT = '[';
const ITEM_LIST_HIDDEN_KEY = 'devyard.itemListHidden';
export const ITEM_LIST_SHORTCUT = ']';

function readCollapsed(storageKey: string): boolean {
  try {
    return localStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(storageKey: string, collapsed: boolean): void {
  try {
    localStorage.setItem(storageKey, collapsed ? '1' : '0');
  } catch {
    return;
  }
}

const NARROW_QUERY = '(max-width: 767px)';

function onNarrowChange(listener: () => void): () => void {
  const media = matchMedia(NARROW_QUERY);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

function isNarrow(): boolean {
  return matchMedia(NARROW_QUERY).matches;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function useCollapsedPanel(storageKey: string, shortcut: string): { collapsed: boolean; toggle: () => void } {
  const [collapsed, setCollapsed] = useState(() => readCollapsed(storageKey));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== shortcut || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) {
        return;
      }
      event.preventDefault();
      setCollapsed((current) => {
        writeCollapsed(storageKey, !current);
        return !current;
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [storageKey, shortcut]);

  return {
    collapsed,
    toggle: () => {
      writeCollapsed(storageKey, !collapsed);
      setCollapsed(!collapsed);
    },
  };
}

export function useSidebarCollapsed(): { collapsed: boolean; narrow: boolean; toggle: () => void } {
  const { collapsed, toggle } = useCollapsedPanel(SIDEBAR_COLLAPSED_KEY, SIDEBAR_SHORTCUT);
  const narrow = useSyncExternalStore(onNarrowChange, isNarrow);
  return { collapsed: collapsed || narrow, narrow, toggle };
}

export function useItemListHidden(): { hidden: boolean; narrow: boolean; toggle: () => void } {
  const { collapsed, toggle } = useCollapsedPanel(ITEM_LIST_HIDDEN_KEY, ITEM_LIST_SHORTCUT);
  const narrow = useSyncExternalStore(onNarrowChange, isNarrow);
  return { hidden: collapsed || narrow, narrow, toggle };
}
