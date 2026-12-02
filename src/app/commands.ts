import type { InboxCommands, ItemCommands } from '../api/index.ts';
import type { InboxService, WatchPoller } from '../sources/index.ts';
import { WorkflowRunner } from '../workflow/index.ts';

export function itemCommands(inbox: InboxService, runner: WorkflowRunner): ItemCommands {
  return {
    create: (team, userId, request) => inbox.createManualItem(team, userId, request),
    async act(_team, item, userId, action, request) {
      await runner.act(item.id, action, request, userId);
    },
    say: (_team, item, userId, text, attachmentIds) => runner.say(item.id, text, userId, attachmentIds),
    steer: (_team, item, userId, { text, mode, attachmentIds }) => runner.steer(item.id, text, userId, mode, attachmentIds),
    cancelSteer: (_team, item, messageId) => runner.cancelSteer(item.id, messageId),
    stopStep: (_team, item) => runner.stopStep(item.id),
    talk: (_team, item, userId, text, attachmentIds) => runner.interactive.talk(item.id, text, userId, attachmentIds),
    stopTurn: (_team, item) => runner.interactive.stop(item.id),
    conversation: (_team, item) => runner.interactive.live(item),
    closeSession: (team, item) => runner.interactive.close(team, item, item.phase),
    split: (_team, item, userId, comment) => runner.split(item.id, comment, userId),
    approveSplit: (_team, item, userId, children) => runner.approveSplit(item.id, children, userId),
    discardSplit: (_team, item) => runner.discardSplit(item.id),
    merge: (_team, items, into, userId, comment) =>
      runner.merge(
        items.map((item) => item.id),
        into.id,
        comment,
        userId,
      ),
  };
}

export function inboxCommands(poller: WatchPoller, inbox: InboxService): InboxCommands {
  return {
    refresh: (team) => poller.refresh(team.id),
    accept: (_team, entry, workflow, userId, options) => inbox.accept(entry.id, workflow, userId, options),
    acceptSeveral: (_team, entries, workflow, userId) =>
      inbox.acceptSeveral(
        entries.map((entry) => entry.id),
        workflow,
        userId,
      ),
    async dismiss(_team, entry) {
      await inbox.dismiss(entry.id);
    },
    async restore(_team, entry) {
      await inbox.restore(entry.id);
    },
    async read(_team, entry) {
      await inbox.read(entry.id);
    },
    lanes: (team) => inbox.lanes(team.id),
  };
}
