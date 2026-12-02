import type { SourcePlugin } from '../../ports/source-plugin.ts';
import { createAsanaSourceAdapter } from './adapter.ts';
import { ASANA_KIND } from './config.ts';

export const asanaPlugin: SourcePlugin = {
  kind: ASANA_KIND,
  create({ env }) {
    return createAsanaSourceAdapter(env['DEVYARD_ASANA_TOKEN']?.trim() ?? '');
  },
};
