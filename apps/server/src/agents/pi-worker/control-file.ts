import { closeSync, existsSync, openSync, readSync, statSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { z } from 'zod';
import type { SessionCommand } from '../../ports/session.ts';

const CHECK_EVERY_MS = 200;
const NEWLINE = 0x0a;

export const sessionCommandSchema: z.ZodType<SessionCommand> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('prompt'), text: z.string().min(1) }),
  z.object({ type: z.literal('cancel') }),
  z.object({ type: z.literal('steer'), text: z.string().min(1) }),
  z.object({ type: z.literal('close') }),
]);

export const controlLineSchema = z.object({ id: z.string().min(1), command: sessionCommandSchema });

export type ControlLine = z.infer<typeof controlLineSchema>;

export interface ControlReader {
  onLine(line: ControlLine): void;
  onBadLine(message: string): void;
}

export function followControl(file: string, after: string, reader: ControlReader): () => void {
  let offset = 0;
  let pending: Buffer = Buffer.alloc(0);
  let skipping = after !== '';
  let watcher: FSWatcher | undefined;
  const take = (text: string): void => {
    const parsed = controlLineSchema.safeParse(jsonOf(text));
    if (!parsed.success) {
      reader.onBadLine(`Devyard skipped a line of ${file} that is no command: ${text.slice(0, 200)}`);
    } else if (skipping) {
      skipping = parsed.data.id !== after;
    } else {
      reader.onLine(parsed.data);
    }
  };
  const read = (): void => {
    if (!existsSync(file)) {
      return;
    }
    watcher ??= watch(file, read);
    const size = statSync(file).size;
    if (size <= offset) {
      return;
    }
    pending = Buffer.concat([pending, bytesOf(file, offset, size - offset)]);
    offset = size;
    const end = pending.lastIndexOf(NEWLINE);
    if (end === -1) {
      return;
    }
    const complete = pending.subarray(0, end).toString('utf8');
    pending = pending.subarray(end + 1);
    complete
      .split('\n')
      .filter((line) => line.trim() !== '')
      .forEach(take);
  };
  const check = setInterval(read, CHECK_EVERY_MS);
  read();
  return () => {
    clearInterval(check);
    watcher?.close();
  };
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function bytesOf(file: string, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  const descriptor = openSync(file, 'r');
  try {
    readSync(descriptor, buffer, 0, length, position);
  } finally {
    closeSync(descriptor);
  }
  return buffer;
}
