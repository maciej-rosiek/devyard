import type { AgentProcess } from '../domain/steps.ts';
import type { AgentProfile } from '../domain/tenancy.ts';
import type { PricedUsage } from './runtime.ts';
import type { ItemSandbox } from './sandbox.ts';

export type SessionCommand = { type: 'prompt'; text: string } | { type: 'cancel' } | { type: 'steer'; text: string } | { type: 'close' };

export type TurnOrigin = 'prompt' | 'steer';

export type TurnEnd = 'ended' | 'cancelled' | 'failed';

export type SessionEnd = 'close' | 'idle' | 'error';

export type SessionEvent =
  | { type: 'opened'; sessionId: string; resumed: boolean }
  | { type: 'accepted'; id: string; command: SessionCommand }
  | { type: 'turn'; id: string | null; origin: TurnOrigin }
  | { type: 'steered'; id: string }
  | { type: 'message'; text: string }
  | { type: 'activity'; line: string }
  | { type: 'stop'; id: string | null; end: TurnEnd; reason: string; usage: PricedUsage[] }
  | { type: 'idle' }
  | { type: 'error'; message: string }
  | { type: 'exit'; code: number; end: SessionEnd };

export interface SessionStart {
  profile: AgentProfile;
  model: string;
  effort: string;
  workingDir: string;
  prompt: string;
  promptFile?: string;
  resumeSession?: string;
  sandbox?: ItemSandbox;
  logFile: string;
  idleMinutes?: number;
}

export interface SessionTarget {
  logFile: string;
  process: AgentProcess | null;
}

export interface SentCommand {
  id: string;
  command: SessionCommand;
}

export interface SessionHandle {
  readonly logFile: string;
  readonly process: AgentProcess | null;
  send(command: SessionCommand): string;
  sent(): SentCommand[];
  events(signal?: AbortSignal): AsyncIterable<SessionEvent>;
  sessionId(): string;
}

export interface AgentSession {
  kind: string;
  open(start: SessionStart): Promise<SessionHandle>;
  attach(target: SessionTarget): SessionHandle;
  hosted(logFile: string): boolean;
}
