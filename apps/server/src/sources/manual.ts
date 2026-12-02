import type { SourceAdapter } from '../ports/source.ts';

export const manualSourceAdapter: SourceAdapter = {
  kind: 'manual',
  poll: () => Promise.resolve([]),
  get: () => Promise.resolve(undefined),
  apply: () => Promise.resolve(),
  archiveStatus: () => '',
  promptValues: () => ({}),
  lanes: () => ({ order: [], open: [] }),
};
