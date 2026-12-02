import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { readJsonFile } from '../shared/json-file.ts';

const CONVERSATION_DIR = 'conversation';
const ENDED_DIR = 'conversations';
const CONVERSATION_FILE = 'conversation.json';

const conversationSchema = z.object({
  phase: z.string(),
  since: z.string(),
  queued: z.array(z.string()),
});

export type Conversation = z.output<typeof conversationSchema>;

export function conversationDirOf(itemDir: string): string {
  return join(itemDir, CONVERSATION_DIR);
}

export function readConversation(itemDir: string): Conversation | null {
  const parsed = readJsonFile(join(conversationDirOf(itemDir), CONVERSATION_FILE), conversationSchema);
  return parsed?.success ? parsed.data : null;
}

export function writeConversation(itemDir: string, conversation: Conversation): void {
  const dir = conversationDirOf(itemDir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, CONVERSATION_FILE), `${JSON.stringify(conversation, null, 2)}\n`);
}

export function endConversation(itemDir: string, phase: string): void {
  const dir = conversationDirOf(itemDir);
  if (!existsSync(dir)) {
    return;
  }
  const endedDir = join(itemDir, ENDED_DIR);
  mkdirSync(endedDir, { recursive: true });
  const ended = readdirSync(endedDir).length + 1;
  renameSync(dir, join(endedDir, `${String(ended).padStart(2, '0')}-${phase}`));
}
