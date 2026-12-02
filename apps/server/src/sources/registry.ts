import type { Source } from '../domain/work.ts';
import type { SourceAdapter } from '../ports/source.ts';
import { manualSourceAdapter } from './manual.ts';

const adaptersByKind = new Map<string, SourceAdapter>([[manualSourceAdapter.kind, manualSourceAdapter]]);

export function registerSourceAdapter(adapter: SourceAdapter): void {
  adaptersByKind.set(adapter.kind, adapter);
}

export function sourceAdapterFor(kind: string): SourceAdapter {
  const adapter = adaptersByKind.get(kind);
  if (!adapter) {
    throw new Error(`no source adapter of the kind "${kind}" is registered`);
  }
  return adapter;
}

export function promptValuesOf(sources: Source[]): Record<string, string> {
  return Object.assign(
    {},
    ...[...adaptersByKind.values()].map((adapter) => adapter.promptValues(sources.filter((source) => source.kind === adapter.kind))),
  );
}
