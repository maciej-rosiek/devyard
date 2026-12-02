import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChatMessage } from '../domain/chat.ts';

export interface TurnFiles {
  contextFile: string;
  replyFile: string;
  proposalFile: string;
}

export function turnFilesOf(turnDir: string): TurnFiles {
  return { contextFile: join(turnDir, 'context.md'), replyFile: join(turnDir, 'reply.md'), proposalFile: join(turnDir, 'proposal.json') };
}

export function replyOf(files: TurnFiles): string {
  return existsSync(files.replyFile) ? readFileSync(files.replyFile, 'utf8').trim() : '';
}

export function withAnswer(messages: ChatMessage[], person: number, answer: ChatMessage): ChatMessage[] {
  let seen = 0;
  const next = messages.findIndex((message) => message.role === 'person' && ++seen > person);
  const at = next === -1 ? messages.length : next;
  return [...messages.slice(0, at), answer, ...messages.slice(at)];
}
