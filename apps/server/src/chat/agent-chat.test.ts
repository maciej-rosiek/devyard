import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vite-plus/test';
import { hostedAgent, sessionFor } from '../agents/index.ts';
import { scriptedProfile } from '../agents/fixtures/scripted-profile.ts';
import { TEST_PROVIDERS_VARIABLE } from '../agents/pi-worker/providers.ts';
import { checkGroup } from '../shared/process-group.ts';
import { AgentChat, BOARD_CHAT, chatTurnSchema } from './agent-chat.ts';
import { boardChatContext } from './context.ts';
import { readSessionFile } from '../sessions/index.ts';

const fakeChatAgent = fileURLToPath(new URL('./fixtures/fake-chat-agent.ts', import.meta.url));
const sessionAgent = fileURLToPath(new URL('../agents/fixtures/session-agent.ts', import.meta.url));

vi.stubEnv(TEST_PROVIDERS_VARIABLE, [fakeChatAgent, sessionAgent].join(delimiter));

function chatOn(provider: string, sessionOf: typeof sessionFor) {
  const dir = mkdtempSync(join(tmpdir(), 'devyard-chat-'));
  const chat = new AgentChat(join(dir, 'chats'), () => undefined, sessionOf);
  const ref = { team: 'web', scope: BOARD_CHAT };
  const board = { workflows: [], items: [] };
  const turn = {
    agent: {
      runtime: hostedAgent,
      profile: scriptedProfile(provider),
      model: `${provider}-model`,
      effort: '',
      timeoutMs: 10_000,
      quietAfterResultMs: 0,
    },
    workingDir: dir,
    promptTemplate: 'Context: {contextFile} Reply: {replyFile} Proposal: {proposalFile}',
    context: (messages: Parameters<typeof boardChatContext>[1]) => boardChatContext(board, messages),
    values: {},
    defaultWorkflow: 'feature',
  };
  const chatDir = join(dir, 'chats', 'web', BOARD_CHAT);
  const host = () => {
    const agentProcess = readSessionFile(chatDir, chatTurnSchema)?.process;
    if (!agentProcess) {
      throw new Error('the chat has no session host');
    }
    return agentProcess;
  };
  return { chat, ref, turn, chatDir, host };
}

const texts = (chat: AgentChat, ref: { team: string; scope: string }) => chat.view(ref).messages.map((message) => message.text);

describe('agent chat', () => {
  it('answers a message with one agent run and keeps the proposal of the agent', async () => {
    // given
    const { chat, ref, turn, chatDir } = chatOn('fake-chat', () => null);

    // when
    const answered = chat.ask(ref, 'Start the dark mode', turn);
    const whileRunning = chat.view(ref);
    await answered;

    // then
    expect(whileRunning).toMatchObject({ running: true, stoppable: false });
    expect(chat.view(ref)).toMatchObject({
      scope: BOARD_CHAT,
      running: false,
      messages: [
        { role: 'person', text: 'Start the dark mode', proposal: null },
        {
          role: 'agent',
          text: 'I propose to start Devyard on the dark mode.',
          proposal: { kind: 'start', title: 'Dark mode', description: 'A dark theme.', repositories: ['acme-web'], workflow: 'feature' },
        },
      ],
    });
    expect(readFileSync(join(chatDir, '001', 'context.md'), 'utf8')).toContain('### person\n\nStart the dark mode');
  });

  it('answers the messages of a conversation as turns of one session, queues a message sent during an answer, and closes the session', async () => {
    // given
    const { chat, ref, turn, chatDir, host } = chatOn('session-agent', sessionFor);

    // when
    const first = chat.ask(ref, 'First question', turn);
    const second = chat.ask(ref, 'Second question', turn);
    await Promise.all([first, second]);
    const hostProcess = host();
    await chat.close(ref);

    // then
    expect(texts(chat, ref)).toEqual(['First question', 'new session, turn 1', 'Second question', 'new session, turn 2']);
    expect(readFileSync(join(chatDir, '002', 'prompt.md'), 'utf8')).toContain('The person wrote a new message in this chat:\n\nSecond question');
    expect(readSessionFile(chatDir, chatTurnSchema)).toMatchObject({ runtime: 'pi', profile: 'fake', pending: [] });
    expect(await checkGroup(hostProcess)).toBe('gone');
  });

  it('stops the answer in flight and answers the next message on the same session', async () => {
    // given
    const { chat, ref, turn } = chatOn('session-agent', sessionFor);
    await chat.ask(ref, 'First question', turn);

    // when
    const slow = chat.ask(ref, 'slow', turn);
    const stopped = await chat.stop(ref);
    await slow;
    await chat.ask(ref, 'And now?', turn);

    // then
    expect(stopped).toBe(true);
    expect(texts(chat, ref)).toEqual(['First question', 'new session, turn 1', 'slow', 'You stopped the answer.', 'And now?', 'new session, turn 2']);
    await chat.close(ref);
  });

  it('resumes the session in a new host when the host of the conversation is gone', async () => {
    // given
    const { chat, ref, turn, chatDir, host } = chatOn('session-agent', sessionFor);
    await chat.ask(ref, 'First question', turn);
    process.kill(-host().group, 'SIGKILL');

    // when
    await chat.ask(ref, 'Still there?', turn);

    // then
    expect(texts(chat, ref).at(-1)).toBe('resumed session, turn 1');
    expect(readFileSync(join(chatDir, 'sessions', '002', 'agent.log'), 'utf8')).toContain('"resumed":true');
    await chat.close(ref);
  });
});
