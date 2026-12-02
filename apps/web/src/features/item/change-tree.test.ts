import { describe, expect, it } from 'vite-plus/test';
import type { GuideBlockView } from '@devyard/server/api/contract.ts';
import { changeTree, fileOrder } from './change-tree.ts';

const FILES = [
  { path: 'docs/guide.md', status: 'M', added: 40, removed: 2 },
  { path: 'src/store.ts', status: 'M', added: 3, removed: 1 },
  { path: 'src/theme.ts', status: 'M', added: 12, removed: 4 },
  { path: 'src/theme.test.ts', status: 'A', added: 30, removed: 0 },
  { path: 'src/ui/switch.tsx', status: 'A', added: 25, removed: 0 },
];

function block(path: string, criticality: number, section: GuideBlockView['section']): GuideBlockView {
  return { id: path, repository: 'acme-web', path, status: 'M', title: '', description: '', criticality, section, hunks: [] };
}

describe('the tree of the changed files', () => {
  it('orders the files by importance: the critical logic first, supporting files and tests last', () => {
    // given
    const blocks = [
      block('src/store.ts', 5, 'main'),
      block('src/theme.ts', 3, 'main'),
      block('src/ui/switch.tsx', 4, 'main'),
      block('src/theme.test.ts', 2, 'tests'),
    ];

    // when
    const guided = fileOrder(changeTree(FILES, (path) => blocks.filter((candidate) => candidate.path === path), 'importance'));
    const unguided = fileOrder(changeTree(FILES, () => [], 'importance'));
    const byPath = fileOrder(changeTree(FILES, () => [], 'path'));

    // then
    expect(guided.map((file) => file.path)).toEqual(['src/store.ts', 'src/ui/switch.tsx', 'src/theme.ts', 'src/theme.test.ts', 'docs/guide.md']);
    expect(unguided.map((file) => file.path)).toEqual(['src/ui/switch.tsx', 'src/theme.ts', 'src/store.ts', 'src/theme.test.ts', 'docs/guide.md']);
    expect(byPath.map((file) => file.path)).toEqual(['docs/guide.md', 'src/ui/switch.tsx', 'src/store.ts', 'src/theme.test.ts', 'src/theme.ts']);
  });
});
