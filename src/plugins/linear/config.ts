import type { ArchiveKind, Source } from '../../domain/work.ts';
import type { SourceAdapter } from '../../ports/source.ts';
import { linearSourceConfigSchema } from './schemas.ts';
import type { LinearSourceConfig } from './schemas.ts';

export const LINEAR_KIND = 'linear';

export function configOf(source: Source): LinearSourceConfig {
  return linearSourceConfigSchema.parse(source.config);
}

export const linearSourceBasics: Pick<SourceAdapter, 'kind' | 'archiveStatus' | 'lanes' | 'promptValues'> = {
  kind: LINEAR_KIND,

  archiveStatus(source: Source, kind: ArchiveKind): string {
    return configOf(source).archiveStatuses[kind];
  },

  lanes(source: Source) {
    const { statusOrder, openStatuses } = configOf(source);
    return { order: statusOrder, open: openStatuses };
  },

  promptValues([linear]: Source[]): Record<string, string> {
    const config = linear ? configOf(linear) : undefined;
    return { linearTeam: config?.team ?? '', linearLabel: config?.label ?? '' };
  },
};
