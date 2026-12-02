import { readFileSync, writeFileSync } from 'node:fs';
import { actingProvider } from '../../agents/fixtures/scripted-provider.ts';

export function createProvider() {
  return actingProvider('fake-guide', () => {
    const changes = readFileSync('changes.md', 'utf8');
    const hunksOf = (path: string): string[] =>
      [...changes.matchAll(/^### (F\d+) (\S+)/gm)]
        .filter(([, , filePath]) => filePath === path)
        .flatMap(([, fileId]) => [...changes.matchAll(new RegExp(`^#### (${fileId}-H\\d+) `, 'gm'))].map(([, hunkId = '']) => hunkId));

    const [firstServiceHunk = '', ...otherServiceHunks] = hunksOf('src/service.ts');

    writeFileSync(
      'guide.json',
      JSON.stringify({
        blocks: [
          {
            id: 'B1',
            hunks: [firstServiceHunk],
            title: 'Price in cents',
            description: 'The service keeps the price in cents.',
            criticality: 4,
            minor: false,
          },
          { id: 'B2', hunks: otherServiceHunks, title: 'Rounding', description: 'The total rounds once at the end.', criticality: 3, minor: false },
          {
            id: 'B3',
            hunks: hunksOf('src/service.test.ts'),
            title: 'Cents test',
            description: 'A test of the price in cents.',
            criticality: 2,
            minor: false,
          },
        ],
        layers: [
          { title: 'Prices', summary: 'The data the change rests on.', blocks: ['B1', 'B2'] },
          { title: 'Tests', summary: 'The proof.', blocks: ['B3'] },
        ],
      }),
    );
    return undefined;
  });
}
