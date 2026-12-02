import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CheckoutPatch, GuideState, ReviewGuideSettings, ReviewGuideView, StoredGuide } from '../domain/review-guide.ts';
import type { Team } from '../domain/tenancy.ts';
import type { Item } from '../domain/work.ts';
import type { ChosenAgent } from '../ports/runtime.ts';
import { errorMessage } from '../shared/errors.ts';
import { readJsonFile } from '../shared/json-file.ts';
import { readPrompt, renderPrompt } from '../shared/prompt.ts';
import { changesFileText } from './changes-file.ts';
import { guideView } from './compose.ts';
import { guideOf } from './normalize.ts';
import { guidedFilesOf } from './patch.ts';
import type { GuidedFile } from './patch.ts';
import { guideAnswerSchema, storedGuideSchema } from './schemas.ts';

const GUIDE_RECORD = 'review-guide.json';
const RUN_DIR = 'run';
const CHANGES_FILE = 'changes.md';
const ANSWER_FILE = 'guide.json';
const PATCHES_FRESH_MS = 10_000;
const SAFE_SCOPE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export interface ReviewGuideDependencies {
  guidesDir: string;
  patchesOf(team: Team, item: Item, scope: string): Promise<CheckoutPatch[]>;
  agentFor(team: Team, settings: ReviewGuideSettings): ChosenAgent;
  announce(item: Item): Promise<void>;
  now(): Date;
  onProblem(where: string, error: unknown): void;
}

export interface GuideStatus {
  state: GuideState;
  outdated: boolean;
}

export interface ReviewGuideService {
  activate(): void;
  view(team: Team, item: Item, scope: string): Promise<ReviewGuideView>;
  status(team: Team, item: Item, scope: string): Promise<GuideStatus>;
  request(team: Team, item: Item, scope: string): Promise<ReviewGuideView>;
  stop(): Promise<void>;
}

function sumOf(values: (number | null)[]): number | null {
  const present = values.filter((value) => value !== null);
  return present.length === 0 ? null : present.reduce((total, value) => total + value, 0);
}

function readAnswer(file: string, files: GuidedFile[]) {
  const parsed = readJsonFile(file, guideAnswerSchema);
  if (parsed === undefined) {
    throw new Error(`the agent wrote no ${ANSWER_FILE}`);
  }
  if (!parsed.success) {
    throw new Error(`${ANSWER_FILE} does not match its schema: ${parsed.error.message}`);
  }
  return guideOf(parsed.data, files);
}

export function createReviewGuideService(deps: ReviewGuideDependencies): ReviewGuideService {
  const running = new Map<string, Promise<void>>();
  const patches = new Map<string, { at: number; patches: Promise<CheckoutPatch[]> }>();
  let abort = new AbortController();
  let active = false;

  const keyOf = (item: Item, scope: string) => `${item.id}/${scope}`;

  function dirOf(item: Item, scope: string): string {
    if (!SAFE_SCOPE.test(scope)) {
      throw new Error(`'${scope}' is not a review of ${item.key}`);
    }
    return join(deps.guidesDir, item.teamId, item.id, scope);
  }

  function readRecord(item: Item, scope: string): StoredGuide | undefined {
    const parsed = readJsonFile(join(dirOf(item, scope), GUIDE_RECORD), storedGuideSchema);
    return parsed?.success ? parsed.data : undefined;
  }

  function writeRecord(item: Item, scope: string, record: StoredGuide): void {
    mkdirSync(dirOf(item, scope), { recursive: true });
    writeFileSync(join(dirOf(item, scope), GUIDE_RECORD), JSON.stringify(record, null, 2));
  }

  function freshPatches(team: Team, item: Item, scope: string): Promise<CheckoutPatch[]> {
    const fresh = deps.patchesOf(team, item, scope);
    patches.set(keyOf(item, scope), { at: deps.now().getTime(), patches: fresh });
    fresh.catch(() => patches.delete(keyOf(item, scope)));
    return fresh;
  }

  function patchesOf(team: Team, item: Item, scope: string): Promise<CheckoutPatch[]> {
    const cached = patches.get(keyOf(item, scope));
    return cached && deps.now().getTime() - cached.at < PATCHES_FRESH_MS ? cached.patches : freshPatches(team, item, scope);
  }

  async function view(team: Team, item: Item, scope: string): Promise<ReviewGuideView> {
    const guide = readRecord(item, scope);
    const files = guidedFilesOf(await patchesOf(team, item, scope));
    const access = { enabled: team.settings.reviewGuide.enabled, canGenerate: active && team.settings.reviewGuide.enabled };
    return guideView(guide, running.has(keyOf(item, scope)), files, access);
  }

  async function status(team: Team, item: Item, scope: string): Promise<GuideStatus> {
    if (readRecord(item, scope) === undefined) {
      return { state: 'none', outdated: false };
    }
    const guide = await view(team, item, scope);
    return { state: guide.state, outdated: guide.state !== 'running' && guide.outdated.length > 0 };
  }

  async function write(item: Item, scope: string, agent: ChosenAgent, files: GuidedFile[], runDir: string, prompt: string): Promise<void> {
    const previous = readRecord(item, scope);
    const base: StoredGuide = {
      state: 'running',
      error: '',
      agent: agent.profile.name,
      model: agent.model,
      costUsd: null,
      startedAt: deps.now().toISOString(),
      endedAt: null,
      blocks: previous?.blocks ?? [],
      layers: previous?.layers ?? [],
    };
    writeRecord(item, scope, base);
    await deps.announce(item);
    try {
      const result = await agent.runtime.run({
        profile: agent.profile,
        model: agent.model,
        effort: agent.effort,
        workingDir: runDir,
        prompt,
        promptFile: join(runDir, 'prompt.md'),
        logFile: join(runDir, 'agent.log'),
        timeoutMs: agent.timeoutMs,
        onOutput: () => undefined,
        signal: abort.signal,
        finishedWhen: { resultFile: join(runDir, ANSWER_FILE), quietMs: agent.quietAfterResultMs },
      });
      const content = readAnswer(join(runDir, ANSWER_FILE), files);
      const costUsd = sumOf(result.usage.map((usage) => usage.costUsd));
      writeRecord(item, scope, { ...base, ...content, state: 'finished', costUsd, endedAt: deps.now().toISOString() });
    } catch (error) {
      writeRecord(item, scope, { ...base, state: 'failed', error: errorMessage(error), endedAt: deps.now().toISOString() });
      throw error;
    } finally {
      await deps.announce(item);
    }
  }

  async function request(team: Team, item: Item, scope: string): Promise<ReviewGuideView> {
    const settings = team.settings.reviewGuide;
    if (!active) {
      throw new Error('Devyard runs no agent in view-only mode: start serve without --view-only to write a review guide.');
    }
    if (!settings.enabled) {
      throw new Error('The team has no review guide: set reviewGuide.enabled in its team.yaml.');
    }
    if (running.has(keyOf(item, scope))) {
      throw new Error(`The agent already writes this review guide of ${item.key}.`);
    }
    const checkouts = await freshPatches(team, item, scope);
    const files = guidedFilesOf(checkouts);
    if (files.length === 0) {
      throw new Error(`${item.key} has no change to guide in this review.`);
    }
    const agent = deps.agentFor(team, settings);
    const runDir = join(dirOf(item, scope), RUN_DIR);
    rmSync(runDir, { recursive: true, force: true });
    mkdirSync(runDir, { recursive: true });
    const changesFile = join(runDir, CHANGES_FILE);
    writeFileSync(changesFile, changesFileText(`${item.key} ${item.title}`, checkouts, files));
    const prompt = renderPrompt(readPrompt(team.settings.promptRoot, settings.prompt), {
      itemKey: item.key,
      title: item.title,
      description: item.description,
      worktreeDir: item.worktreeDir,
      changesFile,
      guideFile: join(runDir, ANSWER_FILE),
      homeDir: team.settings.homeDir,
    });
    writeFileSync(join(runDir, 'prompt.md'), prompt);
    const work = write(item, scope, agent, files, runDir, prompt)
      .catch((error: unknown) => deps.onProblem(`the review guide of ${item.key}`, error))
      .finally(() => running.delete(keyOf(item, scope)));
    running.set(keyOf(item, scope), work);
    return guideView(readRecord(item, scope), true, files, { enabled: true, canGenerate: true });
  }

  return {
    activate() {
      active = true;
    },
    view,
    status,
    request,
    async stop() {
      active = false;
      abort.abort();
      await Promise.all(running.values());
      abort = new AbortController();
    },
  };
}
