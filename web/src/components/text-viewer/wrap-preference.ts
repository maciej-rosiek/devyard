import { useState } from 'react';

const WRAP_KEY_PREFIX = 'devyard.wrap.';

function readWrap(kind: string, fallback: boolean): boolean {
  try {
    const stored = localStorage.getItem(WRAP_KEY_PREFIX + kind);
    return stored === null ? fallback : stored === '1';
  } catch {
    return fallback;
  }
}

function writeWrap(kind: string, wrap: boolean): void {
  try {
    localStorage.setItem(WRAP_KEY_PREFIX + kind, wrap ? '1' : '0');
  } catch {
    return;
  }
}

export function useWrapPreference(kind: string, fallback: boolean): [boolean, () => void] {
  const [wrap, setWrap] = useState(() => readWrap(kind, fallback));
  return [
    wrap,
    () => {
      writeWrap(kind, !wrap);
      setWrap(!wrap);
    },
  ];
}
