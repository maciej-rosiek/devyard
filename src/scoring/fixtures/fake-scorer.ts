import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actingProvider } from '../../agents/fixtures/scripted-provider.ts';

function reportOf(dir: string): string {
  if (readFileSync(join(dir, 'prompt.md'), 'utf8').includes('BROKEN')) {
    return JSON.stringify({ score: 7 });
  }
  const gateFailed = readFileSync(join(dir, 'follow-up.md'), 'utf8').includes(': failed');
  return JSON.stringify({
    score: gateFailed ? 0.4 : 0.9,
    criteria: [{ name: 'gate first time', score: gateFailed ? 0 : 1, note: gateFailed ? 'The gate failed after the build.' : '' }],
    summary: gateFailed ? 'The build missed a failing test.' : 'Clean build.',
    promptIssues: gateFailed ? [{ quote: 'Run the tests', problem: 'It does not say which tests.', suggestion: 'Name the verify command.' }] : [],
  });
}

export function createProvider() {
  return actingProvider('fake-scorer', () => {
    if (existsSync('runs')) {
      mkdirSync('scores', { recursive: true });
      for (const stepId of readdirSync('runs')) {
        writeFileSync(join('scores', `${stepId}.json`), reportOf(join('runs', stepId)));
      }
    } else {
      writeFileSync('score.json', reportOf('.'));
    }
    return undefined;
  });
}
