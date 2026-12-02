import type { ConversationView, ItemDetail, MessageView } from '../../../../src/api/contract.ts';
import type { MutationBodies, RouteCall } from '../client.ts';
import { ME } from './team.ts';

const FIXTURE_ANSWER =
  'This is the fixture mode of the page, so no agent runs. With the Devyard API on port 4710, the agent of the phase answers here.';

interface FixtureItems {
  list(): ItemDetail[];
  replace(items: ItemDetail[]): void;
}

type ConversationRoute = 'talk' | 'stopTurn';

export function conversationOf(item: ItemDetail | undefined): ConversationView {
  return { phase: item?.phase.id ?? '', worktreeDir: item?.worktreeDir ?? '', messages: item?.messages ?? [], turn: null, queued: 0 };
}

function messageOf(item: ItemDetail, author: MessageView['author'], body: string): MessageView {
  return {
    id: `m${item.messages.length + 1}-${Date.now()}`,
    author,
    userName: author === 'person' ? ME.user.name : null,
    steer: null,
    body,
    attachments: [],
    createdAt: new Date().toISOString(),
  };
}

export function conversationHandlers(items: FixtureItems): { [K in ConversationRoute]: (call: RouteCall, body: MutationBodies[K]) => void } {
  return {
    talk: (call, body) =>
      items.replace(
        items.list().map((item) => {
          if (item.key !== call.params.key) return item;
          const asked = { ...item, messages: [...item.messages, messageOf(item, 'person', body.text)] };
          return { ...asked, messages: [...asked.messages, messageOf(asked, 'devyard', FIXTURE_ANSWER)] };
        }),
      ),
    stopTurn: () => undefined,
  };
}
