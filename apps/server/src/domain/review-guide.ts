export interface ReviewGuideSettings {
  enabled: boolean;
  prompt: string;
  profile: string;
  model: string;
  effort: string;
}

export const REVIEW_GUIDE_OFF: ReviewGuideSettings = { enabled: false, prompt: 'review-guide.md', profile: '', model: '', effort: '' };

export interface PatchedFile {
  path: string;
  status: string;
  added: number;
  removed: number;
}

export interface CheckoutPatch {
  repository: string;
  base: string;
  files: PatchedFile[];
  patch: string;
}

export const GUIDE_STATES = ['none', 'running', 'finished', 'failed'] as const;

export type GuideState = (typeof GUIDE_STATES)[number];

export interface GuideBlock {
  id: string;
  repository: string;
  path: string;
  hunks: string[];
  title: string;
  description: string;
  criticality: number;
  minor: boolean;
}

export interface GuideLayer {
  title: string;
  summary: string;
  blocks: string[];
}

export interface GuideContent {
  blocks: GuideBlock[];
  layers: GuideLayer[];
}

export interface StoredGuide extends GuideContent {
  state: Exclude<GuideState, 'none'>;
  error: string;
  agent: string;
  model: string;
  costUsd: number | null;
  startedAt: string;
  endedAt: string | null;
}

export const GUIDE_SECTIONS = ['main', 'minor', 'tests'] as const;

export type GuideSection = (typeof GUIDE_SECTIONS)[number];

export interface GuideBlockView {
  id: string;
  repository: string;
  path: string;
  status: string;
  title: string;
  description: string;
  criticality: number;
  section: GuideSection;
  hunks: string[];
}

export interface GuideLayerView {
  title: string;
  summary: string;
  blocks: GuideBlockView[];
}

export interface ReviewGuideView {
  enabled: boolean;
  canGenerate: boolean;
  state: GuideState;
  error: string;
  agent: string;
  model: string;
  costUsd: number | null;
  startedAt: string | null;
  endedAt: string | null;
  outdated: string[];
  layers: GuideLayerView[];
  minor: GuideBlockView[];
  tests: GuideBlockView[];
  unguided: GuideBlockView[];
}

const TEST_PATH =
  /(^|\/)(tests?|__tests__|e2e|testdata|fixtures)\/|_test\.\w+$|\.(test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|Tests?\.(java|kt|cs|swift|php)$/;

export function isTestPath(path: string): boolean {
  return TEST_PATH.test(path);
}
