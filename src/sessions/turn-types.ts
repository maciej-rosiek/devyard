import type { z } from 'zod';
import type { AgentProcess } from '../domain/steps.ts';
import type { ChosenAgent, PricedUsage } from '../ports/runtime.ts';
import type { OpenedSandbox } from '../ports/sandbox.ts';
import type { AgentSession, TurnEnd } from '../ports/session.ts';
import type { TurnFiles } from './session-file.ts';

export interface SessionRequest<Turn> {
  agent: ChosenAgent;
  workingDir: string;
  turn: Turn;
  promptDir: string;
  facts: string;
  openingPrompt: string;
  followUpPrompt(factsChanged: boolean): string;
  files?: TurnFiles;
  openSandbox?(): Promise<OpenedSandbox>;
  onSent?(host: AgentProcess | null): void;
}

export interface TurnOutcome {
  end: TurnEnd | 'lost';
  reason: string;
  usage: PricedUsage[];
  sessionId: string;
  fresh: boolean;
}

export interface TurnSessionsDependencies<Turn> {
  sessionOf(runtime: string): AgentSession | null;
  turnSchema: z.ZodType<Turn>;
  onTurnEnd(dir: string, turn: Turn, outcome: TurnOutcome): void;
  detached?(): AbortSignal;
}
