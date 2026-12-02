import type { MessageView } from './contract.ts';

export interface TurnView {
  stepName: string;
  startedAt: string;
  answer: string;
  activity: string[];
}

export interface ConversationView {
  phase: string;
  worktreeDir: string;
  messages: MessageView[];
  turn: TurnView | null;
  queued: number;
}
