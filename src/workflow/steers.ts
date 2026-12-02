import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Message } from '../domain/work.ts';

export interface SteerDelivery {
  steers: Message[];
  resumeSession: string;
  fingerprintBefore: string | null;
}

const STEER_FILE = 'steer.md';
export const STEER_STOP = 'steer';
export const PERSON_STOP = 'person';
export const STEERED_SUMMARY = 'A person steered the agent. Devyard runs the phase again with the steer.';
export const PERSON_STOPPED_SUMMARY = 'A person stopped the step.';
export const STEER_NOTE = 'A person steered this run. Read `.devyard/steer.md` first: it comes before the rest of this prompt.';
export const RESUMED_STEER_PROMPT =
  'A person steered you. Read `.devyard/steer.md`, then continue your task with it. Write `.devyard/result.json` as before when you are done.';
export const NO_STEER: SteerDelivery = { steers: [], resumeSession: '', fingerprintBefore: null };

export class StoppedByPerson extends Error {
  constructor() {
    super(PERSON_STOPPED_SUMMARY);
    this.name = 'StoppedByPerson';
  }
}

function steerText(steers: Message[]): string {
  const parts = steers.map((steer, index) => `## Steer ${index + 1}${steer.steer?.mode === 'queue' ? ' (queued)' : ''}\n\n${steer.body}`);
  return `# A person steered you\n\nRead each steer, newest last, and follow it. It changes what you do in this phase. Files attached to a steer are in \`.devyard/attachments/\`.\n\n${parts.join('\n\n')}\n`;
}

export function writeSteers(worktreeDir: string, steers: Message[]): void {
  const file = join(worktreeDir, '.devyard', STEER_FILE);
  if (steers.length === 0) {
    rmSync(file, { force: true });
    return;
  }
  writeFileSync(file, steerText(steers));
}

export function steeredPrompt(prompt: string, steers: Message[], resumeSession: string): string {
  if (steers.length === 0) {
    return prompt;
  }
  return resumeSession === '' ? `${prompt}\n\n${STEER_NOTE}` : RESUMED_STEER_PROMPT;
}
