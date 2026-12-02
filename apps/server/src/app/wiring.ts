import type { ChatRef } from '../chat/index.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Workflow } from '../domain/workflow.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import type { EventBus } from '../ports/source.ts';
import type { RunSourceAgent } from '../ports/source-plugin.ts';
import type { Store } from '../ports/store.ts';
import { errorMessage } from '../shared/errors.ts';
import { loadWorkflows } from '../workflow/index.ts';

export type PersonalAgent = (team: Team, options: { fast: boolean }) => ChosenAgent;

export function eventBus(): EventBus {
  const listeners = new Set<(teamId: string) => void>();
  return {
    publish: (teamId) => listeners.forEach((listener) => listener(teamId)),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function workflowCatalog(): { of(team: Team): Workflow[] } {
  const loaded = new Map<string, Workflow[]>();
  return {
    of(team) {
      const workflows = loaded.get(team.settings.workflowDir) ?? loadWorkflows(team.settings.workflowDir);
      loaded.set(team.settings.workflowDir, workflows);
      return workflows;
    },
  };
}

export function sourceAgentRun(teamOf: (teamId: string) => Team, personalAgent: PersonalAgent): RunSourceAgent {
  return async (source, prompt, logFile) => {
    const team = teamOf(source.teamId);
    const { runtime, ...agent } = personalAgent(team, { fast: true });
    const result = await runtime.run({ ...agent, workingDir: team.settings.homeDir, prompt, logFile, onOutput: () => undefined });
    if (result.exitCode !== 0) {
      throw new Error(`the source agent run ended with exit code ${result.exitCode}, see ${logFile}`);
    }
  };
}

export function reportProblem(where: string): (error: unknown) => void {
  return (error) => console.error(`problem: ${where}: ${errorMessage(error)}`);
}

export function announceChatChange(store: Store, bus: EventBus, chat: ChatRef): void {
  store
    .appendEvent(chat.team, { type: 'chat.changed', scope: chat.scope })
    .then(() => bus.publish(chat.team))
    .catch((error: unknown) => console.error(`Devyard could not announce the chat ${chat.scope}: ${String(error)}`));
}
