import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Step } from '../domain/steps.ts';

const MAX_ACTIVITY_LINES = 200;

export const SCORE_FILE = 'score.json';

export function scoreDirOf(step: Step, scorerId: string, attempt = 1): string {
  return join(step.dir, 'scores', attempt <= 1 ? scorerId : `${scorerId}-${attempt}`);
}

export function writeScorerInputs(dir: string, step: Step, activity: string[], followUp: string): void {
  mkdirSync(dir, { recursive: true });
  for (const name of ['prompt.md', 'result.json', 'message.md']) {
    const from = join(step.dir, name);
    if (existsSync(from)) {
      copyFileSync(from, join(dir, name));
    } else {
      writeFileSync(join(dir, name), '');
    }
  }
  const newestLast = activity.slice(0, MAX_ACTIVITY_LINES).toReversed();
  writeFileSync(join(dir, 'activity.md'), `# What the agent did, oldest first\n\n${newestLast.map((line) => `- ${line}`).join('\n')}\n`);
  writeFileSync(join(dir, 'follow-up.md'), followUp);
}
