import { useState } from 'react';
import { z } from 'zod';

const OPEN_LANES_KEY = 'devyard.inbox.openLanes';

const OPEN_PARENTS_KEY = 'devyard.inbox.openParents';

const OPEN_ITEM_LIST_LANES_KEY = 'devyard.itemList.openLanes';

const openStateSchema = z.record(z.string(), z.boolean());

type OpenState = z.infer<typeof openStateSchema>;

interface OpenToggles {
  isOpen: (id: string, openByDefault: boolean) => boolean;
  toggle: (id: string, open: boolean) => void;
}

function readOpenState(storageKey: string): OpenState {
  try {
    const parsed = openStateSchema.safeParse(JSON.parse(localStorage.getItem(storageKey) ?? '{}'));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function writeOpenState(storageKey: string, state: OpenState): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    return;
  }
}

function useOpenToggles(storageKey: string): OpenToggles {
  const [chosen, setChosen] = useState(() => readOpenState(storageKey));
  return {
    isOpen: (id, openByDefault) => chosen[id] ?? openByDefault,
    toggle: (id, open) => {
      const next = { ...chosen, [id]: open };
      setChosen(next);
      writeOpenState(storageKey, next);
    },
  };
}

export function useOpenLanes(): OpenToggles {
  return useOpenToggles(OPEN_LANES_KEY);
}

export function useOpenParents(): OpenToggles {
  return useOpenToggles(OPEN_PARENTS_KEY);
}

export function useOpenItemListLanes(): OpenToggles {
  return useOpenToggles(OPEN_ITEM_LIST_LANES_KEY);
}
