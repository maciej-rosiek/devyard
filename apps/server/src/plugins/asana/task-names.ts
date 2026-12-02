const KEY_SEPARATOR = /^\s*-\s*/;

export interface TaskName {
  key: string;
  title: string;
}

export function taskNameOf(name: string, keyPattern: string): TaskName {
  const match = keyPattern === '' ? null : new RegExp(keyPattern).exec(name);
  const key = match?.[1] ?? '';
  if (!match || key === '') {
    return { key: '', title: name.trim() };
  }
  const rest = name.slice(match.index + match[0].length).replace(KEY_SEPARATOR, '');
  return { key, title: rest.trim() || name.trim() };
}

export function nameWithKey(title: string, currentName: string, keyPattern: string): string {
  const { key } = taskNameOf(currentName, keyPattern);
  return key === '' || taskNameOf(title, keyPattern).key === key ? title : `${key} - ${title}`;
}
