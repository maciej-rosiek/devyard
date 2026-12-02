import type { SandboxProfile, SandboxSettings } from '../domain/sandbox.ts';
import type { Item } from '../domain/work.ts';

export interface CommandLine {
  program: string;
  args: string[];
}

export type CommandPurpose = 'agent' | 'gate';

export interface PreparedCommand extends CommandLine {
  env: NodeJS.ProcessEnv;
  finish(): Promise<void>;
}

export interface ItemSandbox {
  kind: string;
  prepare(command: CommandLine, workingDir: string, purpose: CommandPurpose): Promise<PreparedCommand>;
}

export interface Credentials {
  env: Record<string, string>;
  filesDir: string;
}

export interface SandboxRequest {
  settings: SandboxSettings;
  profile: SandboxProfile;
  worktreeDir: string;
  readOnlyDirs: string[];
  credentials: Credentials;
  name: string;
}

export interface SandboxAdapter {
  kind: string;
  open(request: SandboxRequest): ItemSandbox;
}

export interface SandboxOpening {
  profile: string;
  item: Item;
  worktreeDir: string;
  readOnlyDirs: string[];
  name: string;
}

export interface OpenedSandbox {
  sandbox: ItemSandbox;
  close(): void;
}
