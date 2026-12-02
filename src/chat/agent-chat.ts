import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { z } from 'zod';
import type { ChatAttachment, ChatMessage, ChatView } from '../domain/chat.ts';
import type { AgentRuntime, ChosenAgent } from '../ports/runtime.ts';
import type { AgentSession } from '../ports/session.ts';
import { chatMessage, readMessages, writeMessages } from './chat-file.ts';
import { TurnSessions } from '../sessions/index.ts';
import type { TurnOutcome } from '../sessions/index.ts';
import { followUpPrompt } from './follow-up.ts';
import { readProposal } from './proposal.ts';
import { replyOf, turnFilesOf, withAnswer } from './turn-files.ts';
import { errorMessage } from '../shared/errors.ts';
import { renderPrompt } from '../shared/prompt.ts';

export const BOARD_CHAT = '_board';

export const chatTurnSchema = z.object({ turnDir: z.string(), person: z.number(), workflow: z.string() });

type ChatSessionTurn = z.output<typeof chatTurnSchema>;

const SAFE_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const ACTIVITY_LINES = 6;

export interface ChatRef {
  team: string;
  scope: string;
}

interface ChatTurn {
  agent: ChosenAgent;
  workingDir: string;
  promptTemplate: string;
  context(messages: ChatMessage[]): string;
  values: Record<string, string>;
  defaultWorkflow: string;
}

interface RunningTurn {
  logFile: string;
  runtime: AgentRuntime;
}

export class AgentChat {
  private readonly chatsDir: string;
  private readonly onChange: (chat: ChatRef) => void;
  private readonly sessionOf: (runtime: string) => AgentSession | null;
  private readonly sessions: TurnSessions<ChatSessionTurn>;
  private readonly runningTurns = new Map<string, RunningTurn>();

  constructor(
    chatsDir: string,
    onChange: (chat: ChatRef) => void = () => undefined,
    sessionOf: (runtime: string) => AgentSession | null = () => null,
  ) {
    this.chatsDir = chatsDir;
    this.onChange = onChange;
    this.sessionOf = sessionOf;
    this.sessions = new TurnSessions({
      sessionOf,
      turnSchema: chatTurnSchema,
      onTurnEnd: (chatDir, turn, outcome) => this.answered(chatDir, turn, outcome),
    });
  }

  view(chat: ChatRef): ChatView {
    const chatDir = this.chatDir(chat);
    const stoppable = this.sessions.answering(chatDir);
    return { scope: chat.scope, running: stoppable || this.runningTurns.has(chatDir), stoppable, messages: readMessages(chatDir) };
  }

  activity(chat: ChatRef): string[] {
    const turn = this.runningTurns.get(this.chatDir(chat));
    return turn ? turn.runtime.activity(turn.logFile).slice(0, ACTIVITY_LINES) : [];
  }

  ask(chat: ChatRef, text: string, turn: ChatTurn, attachments: ChatAttachment[] = []): Promise<void> {
    const chatDir = this.chatDir(chat);
    if (text.trim() === '' && attachments.length === 0) {
      throw new Error('the message is empty');
    }
    const hasSession = this.sessionOf(turn.agent.runtime.kind) !== null;
    if (!hasSession && this.runningTurns.has(chatDir)) {
      throw new Error('the agent still answers the last message');
    }
    const messages = [...readMessages(chatDir), chatMessage('person', text.trim(), null, attachments)];
    writeMessages(chatDir, messages);

    const turnDir = join(chatDir, String(messages.length).padStart(3, '0'));
    mkdirSync(turnDir, { recursive: true });
    const files = turnFilesOf(turnDir);
    writeFileSync(files.contextFile, turn.context(messages));
    const prompt = renderPrompt(turn.promptTemplate, { ...turn.values, ...files });
    if (hasSession) {
      const answered = this.sessions.ask(chatDir, {
        agent: turn.agent,
        workingDir: turn.workingDir,
        turn: { turnDir, person: messages.filter((message) => message.role === 'person').length, workflow: turn.defaultWorkflow },
        promptDir: turnDir,
        facts: turn.context([]),
        openingPrompt: prompt,
        followUpPrompt: (factsChanged) => followUpPrompt({ text: text.trim(), attachments, files, factsChanged }),
      });
      this.onChange(chat);
      return answered;
    }
    const promptFile = join(turnDir, 'prompt.md');
    writeFileSync(promptFile, prompt);

    const logFile = join(turnDir, 'agent.log');
    const { runtime, profile, model, effort, timeoutMs } = turn.agent;
    this.runningTurns.set(chatDir, { logFile, runtime });
    this.onChange(chat);
    return runtime
      .run({ profile, model, effort, timeoutMs, prompt, promptFile, logFile, workingDir: turn.workingDir, onOutput: () => undefined })
      .then(
        (result) => {
          const reply = replyOf(files);
          const answer = reply !== '' ? reply : `The agent gave no answer. Its exit code was ${result.exitCode}.`;
          writeMessages(chatDir, [...readMessages(chatDir), chatMessage('agent', answer, readProposal(files.proposalFile, turn.defaultWorkflow))]);
        },
        (error: unknown) => {
          const reason = errorMessage(error);
          writeMessages(chatDir, [...readMessages(chatDir), chatMessage('agent', `The agent did not run: ${reason}`)]);
        },
      )
      .finally(() => {
        this.runningTurns.delete(chatDir);
        this.onChange(chat);
      });
  }

  stop(chat: ChatRef): Promise<boolean> {
    return this.sessions.stop(this.chatDir(chat));
  }

  close(chat: ChatRef): Promise<void> {
    return this.sessions.close(this.chatDir(chat));
  }

  async pickUp(): Promise<void> {
    const chatDirs = existsSync(this.chatsDir)
      ? readdirSync(this.chatsDir).flatMap((team) => readdirSync(join(this.chatsDir, team)).map((scope) => join(this.chatsDir, team, scope)))
      : [];
    await Promise.all(chatDirs.map((chatDir) => this.sessions.pickUp(chatDir)));
  }

  private answered(chatDir: string, turn: ChatSessionTurn, outcome: TurnOutcome): void {
    const files = turnFilesOf(turn.turnDir);
    const reply = replyOf(files);
    const answer =
      reply !== '' ? chatMessage('agent', reply, readProposal(files.proposalFile, turn.workflow)) : chatMessage('agent', missingAnswer(outcome));
    writeMessages(chatDir, withAnswer(readMessages(chatDir), turn.person, answer));
    const [team = '', scope = ''] = relative(this.chatsDir, chatDir).split(sep);
    this.onChange({ team, scope });
  }

  private chatDir({ team, scope }: ChatRef): string {
    if (!SAFE_SEGMENT.test(team) || !SAFE_SEGMENT.test(scope)) {
      throw new Error(`'${team}/${scope}' is not a chat`);
    }
    return join(this.chatsDir, team, scope);
  }
}

function missingAnswer({ end, reason }: TurnOutcome): string {
  if (end === 'cancelled') {
    return 'You stopped the answer.';
  }
  if (end === 'ended') {
    return `The agent gave no answer. Its turn ended with ${reason}.`;
  }
  return `The agent did not answer: ${reason}`;
}
