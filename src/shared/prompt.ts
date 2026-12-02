import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function renderPrompt(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, value), template);
}

export function readPrompt(promptRoot: string, name: string): string {
  const file = join(promptRoot, name);
  if (!existsSync(file)) {
    throw new Error(`Devyard has no prompt ${file}`);
  }
  return readFileSync(file, 'utf8');
}

export function promptHashOf(template: string): string {
  return createHash('sha256').update(template).digest('hex');
}

export function wordCountOf(text: string): number {
  return text.split(/\s+/).filter((word) => word !== '').length;
}
