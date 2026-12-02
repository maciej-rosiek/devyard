import type { SourcePlugin } from '../../ports/source-plugin.ts';
import { createLinearSourceAdapter } from './adapter.ts';
import { createLinearApiSourceAdapter } from './api-adapter.ts';
import { LINEAR_KIND } from './config.ts';
import { linearGraphql } from './graphql.ts';

export const linearPlugin: SourcePlugin = {
  kind: LINEAR_KIND,
  create({ env, runAgent, runsDir }) {
    const apiKey = env['DEVYARD_LINEAR_API_KEY']?.trim();
    return apiKey ? createLinearApiSourceAdapter(linearGraphql(apiKey)) : createLinearSourceAdapter({ runAgent, runsDir });
  },
};
