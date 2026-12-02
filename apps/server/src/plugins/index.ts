import type { SourcePlugin } from '../ports/source-plugin.ts';
import { asanaPlugin } from './asana/index.ts';
import { githubPlugin } from './github/index.ts';
import { linearPlugin } from './linear/index.ts';

export const SOURCE_PLUGINS: SourcePlugin[] = [linearPlugin, asanaPlugin, githubPlugin];
