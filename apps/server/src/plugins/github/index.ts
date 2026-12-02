import type { SourcePlugin } from '../../ports/source-plugin.ts';
import { createGithubSourceAdapter } from './adapter.ts';
import { GITHUB_KIND } from './config.ts';
import { runGh } from './gh.ts';

export const githubPlugin: SourcePlugin = {
  kind: GITHUB_KIND,
  create() {
    return createGithubSourceAdapter(runGh);
  },
};
