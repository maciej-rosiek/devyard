import type { AssistantMessage, Message, Provider, ToolCall } from '@earendil-works/pi-ai';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import type { FauxContentBlock } from '@earendil-works/pi-ai/providers/faux';

const TURNS_PER_RUN = 50;

interface ToolInput {
  name: string;
  input: ToolCall['arguments'];
}

export interface TurnInput {
  prompt: string;
  toolsDone: boolean;
  messages: Message[];
}

export type Turn = (input: TurnInput) => AssistantMessage | Promise<AssistantMessage>;

export function scriptedProvider(id: string, turn: Turn): Provider {
  const faux = fauxProvider({ provider: id, models: [{ id: `${id}-model`, reasoning: true }] });
  faux.setResponses(
    Array.from({ length: TURNS_PER_RUN }, () => (context: { messages: Message[] }) => {
      const last = context.messages.at(-1);
      return turn({ prompt: lastPrompt(context.messages), toolsDone: last?.role === 'toolResult', messages: context.messages });
    }),
  );
  return faux.provider;
}

export type Act = (prompt: string) => AssistantMessage | undefined | Promise<AssistantMessage | undefined>;

export function actingProvider(id: string, act: Act): Provider {
  return scriptedProvider(id, async ({ prompt }) => (await act(prompt)) ?? answer(`${id}: done`));
}

export function answer(text: string): AssistantMessage {
  return fauxAssistantMessage(text);
}

export function useTools(text: string, calls: ToolInput[]): AssistantMessage {
  const content: FauxContentBlock[] = [fauxText(text), ...calls.map((call) => fauxToolCall(call.name, call.input))];
  return fauxAssistantMessage(content, { stopReason: 'toolUse' });
}

export function writeFile(path: string, content: string): ToolInput {
  return { name: 'write', input: { path, content } };
}

export function runCommand(command: string): ToolInput {
  return { name: 'bash', input: { command } };
}

export function failWith(errorMessage: string): AssistantMessage {
  return fauxAssistantMessage([], { stopReason: 'error', errorMessage });
}

function lastPrompt(messages: Message[]): string {
  const prompt = messages.findLast((message) => message.role === 'user');
  if (prompt === undefined || prompt.role !== 'user') {
    return '';
  }
  return typeof prompt.content === 'string' ? prompt.content : prompt.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
}
