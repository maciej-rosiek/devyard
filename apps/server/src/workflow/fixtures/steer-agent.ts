import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actingProvider } from '../../agents/fixtures/scripted-provider.ts';

export const STEER_CONTROL_VARIABLE = 'STEER_CONTROL_DIR';

async function act(prompt: string): Promise<undefined> {
  const controlDir = process.env[STEER_CONTROL_VARIABLE] ?? '';
  const contractDir = join(process.cwd(), '.devyard');
  const steerFile = join(contractDir, 'steer.md');
  const steer = existsSync(steerFile) ? readFileSync(steerFile, 'utf8') : '';
  appendFileSync(join(controlDir, 'runs.jsonl'), `${JSON.stringify({ prompt, argv: process.argv.slice(2), steer })}\n`);
  const building = prompt.startsWith('build');
  while (building && steer === '' && !existsSync(join(controlDir, 'agent-go'))) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (steer !== '') {
    writeFileSync('steered.txt', steer);
  }
  writeFileSync('built.txt', 'built');
  const unsteeredOutcome = join(controlDir, 'unsteered-outcome');
  const outcome = prompt.startsWith('review')
    ? 'reviewed'
    : steer === '' && existsSync(unsteeredOutcome)
      ? readFileSync(unsteeredOutcome, 'utf8')
      : 'built';
  writeFileSync(
    join(contractDir, 'result.json'),
    JSON.stringify({ outcome, summary: [`steer agent: ${outcome}`], reviewPoints: [], reason: '', expectedRounds: 0, questions: 0 }),
  );
  return undefined;
}

export function createProvider() {
  return actingProvider('steer-agent', act);
}
