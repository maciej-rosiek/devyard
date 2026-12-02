import { readFileSync, writeFileSync } from 'node:fs';
import { actingProvider } from '../../agents/fixtures/scripted-provider.ts';

export function createProvider() {
  return actingProvider('fake-tuner', (prompt) => {
    const promptFile = /prompt `([^`]+)`/.exec(prompt)?.[1] ?? '';
    const current = readFileSync('prompt.md', 'utf8');
    const evidence = [...readFileSync('low-runs.md', 'utf8').matchAll(/step id ([^)]+)\)/g)].map((match) => match[1]);
    writeFileSync(
      'proposal.json',
      JSON.stringify({
        promptFile,
        newContent: `${current.trimEnd()}\nRun the verify command of each repository before you report.\n`,
        rationale: 'The low runs failed the gate on tests that the verify command runs.',
        expectedEffect: 'The gate passes the first time more often.',
        evidence,
      }),
    );
    return undefined;
  });
}
