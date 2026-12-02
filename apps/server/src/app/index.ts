import { join } from 'node:path';
import type { Hono } from 'hono';
import { agentFor, mcpLoginSessions, providerLoginSessions, sessionFor } from '../agents/index.ts';
import { authenticatorOf, boardOf, createApi, itemDetailOf, LOCAL_USER } from '../api/index.ts';
import type { ApiDeps, UserEnv } from '../api/index.ts';
import { AgentChat, createChatService } from '../chat/index.ts';
import { localPreferences } from '../preferences/index.ts';
import type { Team } from '../domain/tenancy.ts';
import { codeHostFor } from '../code-hosts/index.ts';
import { executorFor, patchesOf } from '../executors/index.ts';
import { createReviewGuideService } from '../review-guide/index.ts';
import { ReviewScopes, workspaceInspector } from '../workspace/index.ts';
import { SOURCE_PLUGINS } from '../plugins/index.ts';
import type { EventBus } from '../ports/source.ts';
import type { SourcePluginContext } from '../ports/source-plugin.ts';
import type { Store } from '../ports/store.ts';
import { createInboxService, createSourceWriteBack, createWatchPoller, promptValuesOf, registerSourceAdapter } from '../sources/index.ts';
import type { SourceWriteBack, WatchPoller } from '../sources/index.ts';
import { createPromptTuning } from '../prompt-tuning/index.ts';
import { createScoringService, promptFileOfPhase } from '../scoring/index.ts';
import type { ScoringService } from '../scoring/index.ts';
import { createAttachmentService } from '../attachments/index.ts';
import { createNotificationService, createStallWatch } from '../notifications/index.ts';
import { notifierAdapterFor } from '../notifiers/index.ts';
import { fileCredentialStore } from '../credentials/index.ts';
import { itemSandboxes } from '../sandboxes/index.ts';
import { openStore } from '../store/index.ts';
import { createTriggerService } from '../triggers/index.ts';
import type { TriggerService } from '../triggers/index.ts';
import { ItemWorktrees, workflowOf, WorkflowRunner } from '../workflow/index.ts';
import { inboxCommands, itemCommands } from './commands.ts';
import { announceChatChange, eventBus, reportProblem, sourceAgentRun, workflowCatalog } from './wiring.ts';
import type { PersonalAgent } from './wiring.ts';

const RUNNER_POLL_MS = 30_000;
const WATCH_POLL_MS = 60_000;
const WRITE_BACK_MS = 5_000;
const TRIGGER_SECONDS = 60;
const SCORING_MS = 30_000;
const PROMPT_TUNING_MS = 60_000;
const NOTIFY_MS = 5_000;
const STALL_CHECK_MS = 60_000;
const WORKTREE_CLEANUP_MS = 60 * 60_000;

export interface DevyardOptions {
  databaseUrl: string;
  runsDir: string;
  localFile: string;
  credentialsFile: string;
  loginsFile: string;
  auth: string | undefined;
  agentForOneCommand: string | undefined;
  env: SourcePluginContext['env'];
}

interface Devyard {
  store: Store;
  bus: EventBus;
  api: Hono<UserEnv>;
  runner: WorkflowRunner;
  poller: WatchPoller;
  writeBack: SourceWriteBack;
  triggers: TriggerService;
  scoring: ScoringService;
  start(): void;
  stopActing(): Promise<void>;
  stop(): Promise<void>;
}

export async function openDevyard(options: DevyardOptions): Promise<Devyard> {
  const triggerMs = Number(options.env['DEVYARD_TRIGGER_SECONDS'] ?? TRIGGER_SECONDS) * 1000;
  const store = await openStore(options.databaseUrl);
  const bus = eventBus();
  const preferences = localPreferences(options.localFile, options.agentForOneCommand);
  const workflows = workflowCatalog();
  const teams = new Map((await store.tenancy.allTeams()).map((team) => [team.id, team]));
  const teamOf = (teamId: string): Team => {
    const team = teams.get(teamId);
    if (!team) {
      throw new Error(`Devyard has no team ${teamId}`);
    }
    return team;
  };
  const personalAgent: PersonalAgent = (team, options) => agentFor(team, preferences.choiceOf(team), options);

  const runAgent = sourceAgentRun(teamOf, personalAgent);
  for (const plugin of SOURCE_PLUGINS) {
    registerSourceAdapter(plugin.create({ env: options.env, runAgent, runsDir: join(options.runsDir, '_sources', plugin.kind) }));
  }

  const inboxService = createInboxService({ store, startPhaseOf: (teamId, name) => workflowOf(workflows.of(teamOf(teamId)), name).start });
  const poller = createWatchPoller({ store, inbox: inboxService, autoAcceptUserId: LOCAL_USER.id });
  const phaseOfTeam = (teamId: string, name: string, phaseId: string) =>
    workflows
      .of(teamOf(teamId))
      .find((workflow) => workflow.name === name)
      ?.phases.find((phase) => phase.id === phaseId);
  const writeBack = createSourceWriteBack({ store, phaseOf: phaseOfTeam });
  const notifications = createNotificationService({
    store,
    phaseOf: phaseOfTeam,
    notifierFor: (settings) => notifierAdapterFor(settings.kind).create(settings.config, { env: options.env, fetch }),
    itemUrlOf: async (team, item) => {
      const publicUrl = options.env['DEVYARD_PUBLIC_URL'] ?? '';
      const organization = await store.tenancy.organization(team.organizationId);
      return publicUrl === '' || !organization ? '' : `${publicUrl.replace(/\/$/, '')}/${organization.slug}/${team.slug}/items/${item.key}`;
    },
    onProblem: (where, error) => reportProblem(where)(error),
  });
  const stalls = createStallWatch({ store, now: () => new Date(), publish: (teamId) => bus.publish(teamId) });
  const attachments = createAttachmentService({ store, runsDir: options.runsDir });
  const runner = new WorkflowRunner({
    store,
    attachToMessage: async (team, item, messageId, attachmentIds) =>
      attachments.attachToItem(team, item, await attachments.usable(team, attachmentIds, item.id), messageId),
    agentFor: personalAgent,
    parallelItemsOf: (team) => preferences.parallelItemsOf(team),
    executorFor: (team) => executorFor(team.settings.executor, team.settings.repositories),
    codeHostFor: (team) => codeHostFor(team.settings.codeHost),
    workflowsOf: (team) => workflows.of(team),
    runsDir: options.runsDir,
    pollMs: RUNNER_POLL_MS,
    now: () => new Date(),
    onProblem: (where, error) => reportProblem(where)(error),
    sandboxFor: itemSandboxes(fileCredentialStore(options.credentialsFile), options.loginsFile),
    sessionOf: sessionFor,
  });

  const worktrees = new ItemWorktrees({
    store,
    executorFor: (team) => executorFor(team.settings.executor, team.settings.repositories),
    runsDir: options.runsDir,
    now: () => new Date(),
    publish: (teamId) => bus.publish(teamId),
  });
  const removeExpiredWorktrees = async (): Promise<void> => {
    for (const problem of await worktrees.removeExpired()) {
      console.error(`problem: kept the worktree of ${problem}`);
    }
  };

  const scoring = createScoringService({
    store,
    agentFor: (team, scorer) => {
      const choice = scorer.profile === '' ? preferences.choiceOf(team) : { profile: scorer.profile, model: '', effort: '' };
      const chosen = agentFor(team, choice, { fast: false });
      return { ...chosen, model: scorer.model === '' ? chosen.model : scorer.model, effort: scorer.effort === '' ? chosen.effort : scorer.effort };
    },
    freeSlots: (team) => Math.max(1, preferences.parallelItemsOf(team)) - runner.workingCount(team.id),
    promptFileOf: async (team, step) => {
      const item = await store.work.item(step.itemId);
      return promptFileOfPhase(
        workflows.of(team).find((workflow) => workflow.name === item?.workflow),
        step.phase,
      );
    },
    now: () => new Date(),
    onProblem: (where, error) => reportProblem(where)(error),
  });

  const reviewScopes = new ReviewScopes();
  const reviewGuides = createReviewGuideService({
    guidesDir: join(options.runsDir, '_guides'),
    patchesOf: async (team, item, scope) => patchesOf(item.worktreeDir, item.repositories, (await reviewScopes.scopeOf(team, item, scope)).ranges),
    agentFor: (team, settings) => {
      const choice = settings.profile === '' ? preferences.choiceOf(team) : { profile: settings.profile, model: '', effort: '' };
      const chosen = agentFor(team, choice, { fast: false });
      return {
        ...chosen,
        model: settings.model === '' ? chosen.model : settings.model,
        effort: settings.effort === '' ? chosen.effort : settings.effort,
      };
    },
    announce: async (item) => {
      await store.appendEvent(item.teamId, { type: 'guide.changed', itemId: item.id });
      bus.publish(item.teamId);
    },
    now: () => new Date(),
    onProblem: (where, error) => reportProblem(where)(error),
  });

  const triggers = createTriggerService({
    store,
    env: options.env,
    codeHostFor: (team) => codeHostFor(team.settings.codeHost),
    workflowsOf: (team) => workflows.of(team),
    isWorkingOn: (itemId) => runner.isWorkingOn(itemId),
    publish: (teamId) => bus.publish(teamId),
    now: () => new Date(),
  });

  const promptTuning = createPromptTuning({
    store,
    agentFor: (team) => personalAgent(team, { fast: false }),
    codeHostFor: (team) => codeHostFor(team.settings.codeHost),
    runsDir: options.runsDir,
    now: () => new Date(),
    onProblem: (where, error) => reportProblem(where)(error),
  });

  const chat = new AgentChat(join(options.runsDir, '_chats'), (changed) => announceChatChange(store, bus, changed), sessionFor);

  const deps: ApiDeps = {
    store,
    bus,
    authenticator: authenticatorOf(options.auth),
    workflows: { workflowsOf: async (team) => workflows.of(team) },
    items: itemCommands(inboxService, runner),
    attachments,
    inbox: inboxCommands(poller, inboxService),
    chats: createChatService({
      store,
      chat,
      agentFor: (team) => personalAgent(team, { fast: false }),
      workflowsOf: async (team) => workflows.of(team),
      boardOf: (team) => boardOf(deps, team),
      itemOf: async (team, item, viewer) => {
        const organization = (await store.tenancy.organizationsOf(viewer.id)).find((candidate) => candidate.id === team.organizationId);
        const detail = await itemDetailOf(deps, team, { organization: organization?.slug ?? '', team: team.slug }, item, viewer);
        return { ...detail, attachments: await store.attachments.attachmentsOfItem(item.id) };
      },
      promptValuesOf: async (team) => promptValuesOf(await store.intake.sources(team.id)),
      attachments,
    }),
    inspector: workspaceInspector(options.runsDir, reviewScopes),
    preferences,
    providerLogins: providerLoginSessions(options.loginsFile, () => preferences.forgetProfiles()),
    mcpServerLogins: mcpLoginSessions(options.loginsFile),
    liveWork: { isWorkingOn: (itemId) => runner.isWorkingOn(itemId), isRunningAgent: (itemId) => runner.isRunningAgent(itemId) },
    triggers,
    promptTuning,
    scoring,
    reviewGuides,
    worktrees: {
      archived: (team, item) => worktrees.archived(team, item),
      restore: (team, item) => worktrees.restore(team, item),
      remove: (team, item) => worktrees.removeNow(team, item),
      sync: async (team, item, scope) => {
        if (runner.isWorkingOn(item.id)) {
          throw new Error(`An agent works on ${item.key}, so Devyard does not move its worktree now. Sync after the step.`);
        }
        return reviewScopes.sync(team, item, scope);
      },
    },
  };

  const timers: NodeJS.Timeout[] = [];
  let unsubscribe: () => void = () => undefined;
  let acting = false;
  const stopActing = async (): Promise<void> => {
    if (!acting) {
      return;
    }
    acting = false;
    timers.splice(0).forEach(clearInterval);
    unsubscribe();
    await runner.stop();
    await scoring.stop();
    await reviewGuides.stop();
    promptTuning.stop();
  };
  return {
    store,
    bus,
    api: createApi(deps),
    runner,
    poller,
    writeBack,
    triggers,
    scoring,
    start() {
      if (acting) {
        return;
      }
      acting = true;
      runner.start();
      scoring.activate();
      reviewGuides.activate();
      unsubscribe = bus.subscribe(() => {
        runner.wake();
        void writeBack.pass();
        void notifications.pass().catch(reportProblem('notifications'));
      });
      timers.push(setInterval(() => void poller.pollDue().catch(reportProblem('watches')), WATCH_POLL_MS));
      timers.push(setInterval(() => void writeBack.pass().catch(reportProblem('write-back')), WRITE_BACK_MS));
      timers.push(setInterval(() => void notifications.pass().catch(reportProblem('notifications')), NOTIFY_MS));
      timers.push(setInterval(() => void stalls.pass().catch(reportProblem('stalled agents')), STALL_CHECK_MS));
      timers.push(setInterval(() => void triggers.runDue().catch(reportProblem('triggers')), triggerMs));
      timers.push(setInterval(() => void scoring.pass().catch(reportProblem('scoring')), SCORING_MS));
      timers.push(setInterval(() => void promptTuning.runDue().catch(reportProblem('prompt tuning')), PROMPT_TUNING_MS));
      timers.push(setInterval(() => void removeExpiredWorktrees().catch(reportProblem('worktrees')), WORKTREE_CLEANUP_MS));
      void poller.pollDue().catch(reportProblem('watches'));
      void triggers.runDue().catch(reportProblem('triggers'));
      void attachments.removeStaleStaged().catch(reportProblem('attachments'));
      void chat.pickUp().catch(reportProblem('chats'));
      void removeExpiredWorktrees().catch(reportProblem('worktrees'));
    },
    stopActing,
    async stop() {
      await stopActing();
      await store.close();
    },
  };
}

export { itemCommands } from './commands.ts';
export { runnerLease, thisProcess } from './runner-lease.ts';
