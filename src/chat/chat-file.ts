import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { ChatMessage } from '../domain/chat.ts';
import { chatProposalSchema } from './proposal.ts';
import { readJsonFile } from '../shared/json-file.ts';

const CHAT_FILE = 'chat.json';

const chatFileSchema = z.object({
  messages: z.array(
    z.object({
      role: z.enum(['person', 'agent']),
      text: z.string(),
      at: z.string(),
      proposal: chatProposalSchema.nullish().transform((proposal) => proposal ?? null),
      attachments: z
        .array(z.object({ id: z.string(), name: z.string(), mediaType: z.string(), size: z.number(), path: z.string() }))
        .nullish()
        .transform((attachments) => attachments ?? []),
    }),
  ),
});

export function readMessages(chatDir: string): ChatMessage[] {
  const file = join(chatDir, CHAT_FILE);
  const parsed = readJsonFile(file, chatFileSchema);
  if (!parsed) {
    return [];
  }
  if (!parsed.success) {
    throw new Error(`${file} is not a chat file: ${parsed.error.message}`);
  }
  return parsed.data.messages;
}

export function writeMessages(chatDir: string, messages: ChatMessage[]): void {
  mkdirSync(chatDir, { recursive: true });
  writeFileSync(join(chatDir, CHAT_FILE), `${JSON.stringify({ messages }, null, 2)}\n`);
}

export function chatMessage(
  role: ChatMessage['role'],
  text: string,
  proposal: ChatMessage['proposal'] = null,
  attachments: ChatMessage['attachments'] = [],
): ChatMessage {
  return { role, text, at: new Date().toISOString(), proposal, attachments };
}
