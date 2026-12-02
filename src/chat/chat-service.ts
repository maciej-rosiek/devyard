import type { AttachmentService } from '../attachments/index.ts';
import type { ChatAttachment, ChatView } from '../domain/chat.ts';
import type { Team, User } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import type { Store } from '../ports/store.ts';
import { readPrompt } from '../shared/prompt.ts';
import { AgentChat, BOARD_CHAT } from './agent-chat.ts';
import { boardChatContext, itemChatContext } from './context.ts';
import type { BoardChatFacts, ItemChatFacts } from './context.ts';

const BOARD_PROMPT = 'chat-board.md';
const ITEM_PROMPT = 'chat-item.md';

interface ChatServiceDependencies {
  store: Store;
  chat: AgentChat;
  agentFor(team: Team): ChosenAgent;
  workflowsOf(team: Team): Promise<Workflow[]>;
  boardOf(team: Team): Promise<BoardChatFacts>;
  itemOf(team: Team, item: Item, viewer: User): Promise<ItemChatFacts>;
  promptValuesOf(team: Team): Promise<Record<string, string>>;
  attachments: AttachmentService;
}

interface ChatService {
  view(team: Team, scope: string): Promise<ChatView>;
  say(team: Team, scope: string, user: User, text: string, attachmentIds: string[]): Promise<void>;
  stop(team: Team, scope: string): Promise<boolean>;
  close(team: Team, scope: string): Promise<void>;
}

export function createChatService(deps: ChatServiceDependencies): ChatService {
  const { store, chat } = deps;
  return {
    view: async (team, scope) => chat.view({ team: team.id, scope }),
    stop: (team, scope) => chat.stop({ team: team.id, scope }),
    close: (team, scope) => chat.close({ team: team.id, scope }),
    async say(team, scope, user, text, attachmentIds) {
      const linked = await deps.attachments.attachToChat(scope, await deps.attachments.usable(team, attachmentIds, null));
      const files: ChatAttachment[] = linked.map(({ id, name, mediaType, size, path }) => ({ id, name, mediaType, size, path }));
      const workflows = await deps.workflowsOf(team);
      const shared = { agent: deps.agentFor(team), defaultWorkflow: workflows[0]?.name ?? '' };
      const values = { ...(await deps.promptValuesOf(team)), homeDir: team.settings.homeDir };
      if (scope === BOARD_CHAT) {
        const board = await deps.boardOf(team);
        void chat.ask(
          { team: team.id, scope },
          text,
          {
            ...shared,
            workingDir: team.settings.homeDir,
            promptTemplate: readPrompt(team.settings.promptRoot, BOARD_PROMPT),
            context: (messages) => boardChatContext(board, messages),
            values,
          },
          files,
        );
        return;
      }
      const item = await store.work.itemByKey(team.id, scope);
      if (!item) {
        throw new Error(`Devyard has no item ${scope}`);
      }
      const facts = await deps.itemOf(team, item, user);
      void chat.ask(
        { team: team.id, scope },
        text,
        {
          ...shared,
          workingDir: item.worktreeDir === '' ? team.settings.homeDir : item.worktreeDir,
          promptTemplate: readPrompt(team.settings.promptRoot, ITEM_PROMPT),
          context: (messages) => itemChatContext(facts, messages),
          values: { ...values, itemId: item.key },
        },
        files,
      );
    },
  };
}
