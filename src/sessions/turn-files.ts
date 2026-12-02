import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import type { TurnFiles } from './session-file.ts';

const CHUNK_BYTES = 64 * 1024;

export function fileSize(file: string): number {
  return existsSync(file) ? statSync(file).size : 0;
}

export function mirrorTurnLog(hostLog: string, logFrom: number, files: TurnFiles): void {
  const copied = logFrom + fileSize(files.log);
  const size = fileSize(hostLog);
  if (size <= copied) {
    return;
  }
  mkdirSync(dirname(files.log), { recursive: true });
  const source = openSync(hostLog, 'r');
  try {
    const buffer = Buffer.alloc(CHUNK_BYTES);
    for (let position = copied; position < size;) {
      const read = readSync(source, buffer, 0, Math.min(CHUNK_BYTES, size - position), position);
      if (read === 0) {
        return;
      }
      appendFileSync(files.log, buffer.subarray(0, read));
      position += read;
    }
  } finally {
    closeSync(source);
  }
}

export function appendAnswer(files: TurnFiles, text: string): void {
  mkdirSync(dirname(files.answer), { recursive: true });
  appendFileSync(files.answer, fileSize(files.answer) === 0 ? text : `\n\n${text}`);
}
