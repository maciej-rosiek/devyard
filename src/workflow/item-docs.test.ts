import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { countDecisionRecords } from './decision-records.ts';
import { itemDocFiles } from './item-docs.ts';

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function record(status: string, itemKey: string): string {
  return `# A decision\n\n- Status: \`${status}\`\n- Task: \`${itemKey}\`\n`;
}

describe('item docs in a shared folder', () => {
  it('counts and shows only the decision records whose record line names the item', () => {
    // given
    const worktree = mkdtempSync(join(tmpdir(), 'devyard-docs-'));
    dirs.push(worktree);
    const decisions = join(worktree, 'projects', 'GOAL-7-faster-checkout', 'decisions');
    mkdirSync(decisions, { recursive: true });
    writeFileSync(join(worktree, 'projects', 'GOAL-7-faster-checkout', 'README.md'), '# Faster checkout\n');
    writeFileSync(join(decisions, '001-card-first.md'), record('Open', 'GOAL-7-2'));
    writeFileSync(join(decisions, '002-wallets.md'), record('Answered', 'GOAL-7-3'));
    const settings = { itemDocsDir: 'projects', itemDocsFolder: '{groupKey}', itemRecordLine: 'Task' };
    const item = { key: 'GOAL-7-2', groupKey: 'GOAL-7' };

    // when
    const counts = countDecisionRecords(worktree, settings, item);
    const files = itemDocFiles(worktree, settings, item);

    // then
    expect(counts).toEqual({ open: 1, answered: 0, assumed: 0 });
    expect(files).toEqual(['projects/GOAL-7-faster-checkout/README.md', 'projects/GOAL-7-faster-checkout/decisions/001-card-first.md']);
  });

  it('counts the sections of decisions.md and the record files of the old decisions folder together', () => {
    // given
    const worktree = mkdtempSync(join(tmpdir(), 'devyard-docs-'));
    dirs.push(worktree);
    const folder = join(worktree, 'docs', 'items', 'WEB-4-dark-theme');
    mkdirSync(join(folder, 'decisions'), { recursive: true });
    writeFileSync(join(folder, 'decisions', '001-theme-store.md'), record('Open', 'WEB-4'));
    writeFileSync(
      join(folder, 'decisions.md'),
      [
        '# Decisions',
        '',
        '## 002: The theme button',
        '',
        '- Status: Open',
        '',
        '### Question',
        '',
        'Where does the button go?',
        '',
        '## 003: The first visit',
        '',
        '- Status: Answered',
        '',
        '## 004: The data colors',
        '',
        '- Status: Assumed',
        '',
        '## 005. The empty state',
        '',
        '- Status: Open',
        '',
      ].join('\n'),
    );
    const settings = { itemDocsDir: 'docs/items', itemDocsFolder: '{itemKey}', itemRecordLine: '' };

    // when
    const counts = countDecisionRecords(worktree, settings, { key: 'WEB-4', groupKey: '' });

    // then
    expect(counts).toEqual({ open: 3, answered: 1, assumed: 1 });
  });
});
