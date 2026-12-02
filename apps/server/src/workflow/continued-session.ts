import type { Step } from '../domain/steps.ts';
import type { Message } from '../domain/work.ts';
import { previousAgentStep } from './contract-files.ts';
import { STEER_NOTE } from './steers.ts';

const CONTINUED_PROMPT =
  'You continue your session of this phase. Devyard wrote the files of `.devyard/` again: read `thread.md` for the answers and messages since your last turn, and `previous-step.md`. Files of the worktree may have changed meanwhile. Then go on with the task of this phase as your first prompt describes it, and write `.devyard/result.json` as your last action, as before.';

export interface SessionToContinue {
  phase: string;
  agent: string;
  promptFile: string;
  promptHash: string;
}

export function sessionToContinue(steps: Step[], { phase, agent, promptFile, promptHash }: SessionToContinue): string {
  const previous = previousAgentStep(steps);
  const continues =
    previous !== null &&
    previous.phase === phase &&
    previous.state === 'finished' &&
    previous.agent === agent &&
    previous.promptFile === promptFile &&
    previous.promptHash === promptHash;
  return continues ? previous.sessionId : '';
}

export function continuedPrompt(steers: Message[]): string {
  return steers.length === 0 ? CONTINUED_PROMPT : `${CONTINUED_PROMPT}\n\n${STEER_NOTE}`;
}
