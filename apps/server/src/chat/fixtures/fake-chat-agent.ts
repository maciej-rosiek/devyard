import { writeFileSync } from 'node:fs';
import { actingProvider } from '../../agents/fixtures/scripted-provider.ts';

export function createProvider() {
  return actingProvider('fake-chat', (prompt) => {
    const fileAfter = (label: string): string => new RegExp(`${label}: (\\S+)`).exec(prompt)?.[1] ?? '';
    writeFileSync(fileAfter('Reply'), 'I propose to start Devyard on the dark mode.');
    writeFileSync(
      fileAfter('Proposal'),
      JSON.stringify({ kind: 'start', title: 'Dark mode', description: 'A dark theme.', repositories: ['acme-web'] }),
    );
    return undefined;
  });
}
