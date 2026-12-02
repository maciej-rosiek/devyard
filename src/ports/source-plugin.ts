import type { Source } from '../domain/work.ts';
import type { SourceAdapter } from './source.ts';

export type RunSourceAgent = (source: Source, prompt: string, logFile: string) => Promise<void>;

export interface SourcePluginContext {
  env: Readonly<Record<string, string | undefined>>;
  runAgent: RunSourceAgent;
  runsDir: string;
}

export interface SourcePlugin {
  kind: string;
  create(context: SourcePluginContext): SourceAdapter;
}
