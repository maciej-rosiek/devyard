import { useState } from 'react';

const KEY_PREFIX = 'devyard.';

function readChoice<Value extends string>(name: string, options: readonly { value: Value }[], fallback: Value): Value {
  try {
    const stored = localStorage.getItem(KEY_PREFIX + name);
    return options.find((option) => option.value === stored)?.value ?? fallback;
  } catch {
    return fallback;
  }
}

export function useStoredChoice<Value extends string>(
  name: string,
  options: readonly { value: Value }[],
  fallback: Value,
): [Value, (value: Value) => void] {
  const [choice, setChoice] = useState(() => readChoice(name, options, fallback));
  return [
    choice,
    (value) => {
      setChoice(value);
      try {
        localStorage.setItem(KEY_PREFIX + name, value);
      } catch {
        return;
      }
    },
  ];
}
