export type TemplateValues = (path: string) => unknown;

const PLACEHOLDER = /\{([a-zA-Z0-9_.-]+)\}/g;

function textOf(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function renderTemplate(template: string, valueOf: TemplateValues): string {
  return template.replace(PLACEHOLDER, (_, path: string) => textOf(valueOf(path)));
}

export function valueAtPath(root: unknown, path: string): unknown {
  let current: unknown = root;
  for (const part of path.split('.')) {
    if (current === null || typeof current !== 'object' || !(part in current)) {
      return undefined;
    }
    current = Object.entries(current).find(([key]) => key === part)?.[1];
  }
  return current;
}

export function dateValues(at: Date, timeZone: string): Record<string, string> {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  return { date, time };
}
