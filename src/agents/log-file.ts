import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { z } from 'zod';

const jsonObjectSchema = z.record(z.string(), z.unknown());

const TAIL_BYTES = 256 * 1024;

export function logSize(logFile: string): number {
  return existsSync(logFile) ? statSync(logFile).size : 0;
}

export function logText(logFile: string, fromByte = 0): string {
  const size = logSize(logFile);
  return size <= fromByte ? '' : readBytes(logFile, fromByte, size - fromByte);
}

export function logTail(logFile: string, bytes = TAIL_BYTES): string {
  const size = logSize(logFile);
  const length = Math.min(size, bytes);
  const text = length === 0 ? '' : readBytes(logFile, size - length, length);
  return size > length ? text.slice(text.indexOf('\n') + 1) : text;
}

export function logHead(logFile: string, bytes: number): string {
  const length = Math.min(logSize(logFile), bytes);
  return length === 0 ? '' : readBytes(logFile, 0, length);
}

export function lastOutputAt(logFile: string): string | null {
  return existsSync(logFile) ? statSync(logFile).mtime.toISOString() : null;
}

export function jsonEvents(text: string): Record<string, unknown>[] {
  return text.split('\n').flatMap((line) => {
    const event = jsonOfLine(line);
    return event ? [event] : [];
  });
}

export function sessionIdOf(text: string, keys: string[]): string {
  for (const event of jsonEvents(text)) {
    const id = keys.map((key) => event[key]).find((value): value is string => typeof value === 'string' && value !== '');
    if (id !== undefined) {
      return id;
    }
  }
  return '';
}

export function plainLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !jsonOfLine(line));
}

export function jsonOfLine(line: string): Record<string, unknown> | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{')) {
    return undefined;
  }
  try {
    const parsed = jsonObjectSchema.safeParse(JSON.parse(trimmed));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function readBytes(file: string, position: number, length: number): string {
  const buffer = Buffer.alloc(length);
  const descriptor = openSync(file, 'r');
  try {
    readSync(descriptor, buffer, 0, length, position);
  } finally {
    closeSync(descriptor);
  }
  return buffer.toString('utf8');
}
