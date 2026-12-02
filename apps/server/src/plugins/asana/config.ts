import type { ArchiveKind, Source } from '../../domain/work.ts';
import type { SourceAdapter } from '../../ports/source.ts';
import { asanaSourceConfigSchema } from './schemas.ts';
import type { AsanaSourceConfig } from './schemas.ts';

export const ASANA_KIND = 'asana';

export function configOf(source: Source): AsanaSourceConfig {
  return asanaSourceConfigSchema.parse(source.config);
}

export const asanaSourceBasics: Pick<SourceAdapter, 'kind' | 'archiveStatus' | 'lanes' | 'promptValues'> = {
  kind: ASANA_KIND,

  archiveStatus(source: Source, kind: ArchiveKind): string {
    return configOf(source).archiveStatuses[kind];
  },

  lanes(source: Source) {
    const config = configOf(source);
    if (config.shape === 'goals') {
      return { order: [], open: [], hidden: config.hiddenStatuses };
    }
    const order = config.statusOrder.length > 0 ? config.statusOrder : config.statusField === '' ? config.sections : [];
    return { order, open: config.openStatuses.length > 0 ? config.openStatuses : order, hidden: config.hiddenStatuses };
  },

  promptValues([asana]: Source[]): Record<string, string> {
    return { asanaProject: asana ? configOf(asana).project : '' };
  },
};
