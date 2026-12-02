import { existsSync, statSync } from 'node:fs';
import type { Step } from '../domain/steps.ts';
import type { Store } from '../ports/store.ts';
import { turnFilesOf } from './interactive-turn.ts';

const ANNOUNCE_EVERY_MS = 1_000;

export function watchTurnOutput(store: Store, step: Step): () => void {
  const { log, answer } = turnFilesOf(step.dir);
  let announced = 0;
  const timer = setInterval(() => {
    const written = sizeOf(log) + sizeOf(answer);
    if (written !== announced) {
      announced = written;
      void store.steps.announceOutput(step.id, new Date().toISOString()).catch(() => undefined);
    }
  }, ANNOUNCE_EVERY_MS);
  return () => clearInterval(timer);
}

function sizeOf(file: string): number {
  return existsSync(file) ? statSync(file).size : 0;
}
