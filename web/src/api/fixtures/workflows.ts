import type { PhaseSummary, WorkflowSummary } from '../../../../src/api/contract.ts';
import type { PersonAction } from '../../../../src/domain/workflow.ts';

const MINUTE = 60_000;
const loadedAt = Date.now();

export function minutesAgo(minutes: number): string {
  return new Date(loadedAt - minutes * MINUTE).toISOString();
}

export function hoursAgo(hours: number): string {
  return minutesAgo(hours * 60);
}

export const ORGANIZATION = 'acme';
export const TEAM = 'web';

function phase(id: string, title: string, kind: PhaseSummary['kind'], lane: PhaseSummary['lane']): PhaseSummary {
  return { id, title, kind, lane };
}

const FEATURE: WorkflowSummary = {
  name: 'feature',
  title: 'Feature',
  description: 'Specify with questions, review the spec, build behind the gate, review the code.',
  phases: [
    phase('ready', 'Ready', 'person', 'ready'),
    phase('specifying', 'Specifying', 'agent', 'working'),
    phase('needs-input', 'Needs input', 'person', 'waiting'),
    phase('needs-session', 'Needs a session', 'person', 'waiting'),
    phase('spec-review', 'Spec review', 'person', 'review'),
    phase('building', 'Building', 'agent', 'working'),
    phase('gate', 'Gate', 'command', 'working'),
    phase('reviewing', 'Reviewing', 'agent', 'working'),
    phase('code-review', 'Code review', 'person', 'review'),
    phase('done', 'Done', 'done', 'done'),
  ],
  splits: true,
  merges: true,
};

const BUGFIX: WorkflowSummary = {
  name: 'bugfix',
  title: 'Bug fix',
  description: 'Reproduce, fix with a regression test, pass the gate, review the code.',
  phases: [
    phase('ready', 'Ready', 'person', 'ready'),
    phase('diagnosing', 'Diagnosing', 'agent', 'working'),
    phase('needs-input', 'Needs input', 'person', 'waiting'),
    phase('fixing', 'Fixing', 'agent', 'working'),
    phase('gate', 'Gate', 'command', 'working'),
    phase('code-review', 'Code review', 'person', 'review'),
    phase('done', 'Done', 'done', 'done'),
  ],
  splits: true,
  merges: true,
};

const CHORE: WorkflowSummary = {
  name: 'chore',
  title: 'Small change',
  description: 'One build step and the gate, for a change without open decisions.',
  phases: [
    phase('ready', 'Ready', 'person', 'ready'),
    phase('building', 'Building', 'agent', 'working'),
    phase('gate', 'Gate', 'command', 'working'),
    phase('code-review', 'Code review', 'person', 'review'),
    phase('done', 'Done', 'done', 'done'),
  ],
  splits: false,
  merges: false,
};

export const WORKFLOWS = [FEATURE, BUGFIX, CHORE];

function action(id: string, label: string, style: PersonAction['style'], to: string | null, extra: Partial<PersonAction> = {}): PersonAction {
  return { id, label, description: '', style, requiresText: false, to, runs: null, resetCounters: [], ...extra };
}

export const ACTIONS_OF_FORM = {
  none: [],
  questions: [action('answer', 'Send answers', 'primary', 'specifying')],
  session: [
    action('answer', 'Send answer', 'primary', 'specifying', { requiresText: true }),
    action('build', 'The spec is approved: build', 'secondary', 'building'),
  ],
  'spec-review': [
    action('approve', 'Approve the spec and build', 'primary', 'building'),
    action('request-changes', 'Request changes', 'secondary', 'specifying', { requiresText: true }),
  ],
  'code-review': [
    action('publish', 'Open draft pull requests', 'primary', null, { runs: 'publish' }),
    action('done', 'Mark as done', 'secondary', 'done'),
    action('request-changes', 'Request changes', 'secondary', 'building', { requiresText: true }),
  ],
} satisfies Record<string, PersonAction[]>;

export function workflowNamed(name: string): WorkflowSummary {
  return WORKFLOWS.find((workflow) => workflow.name === name) ?? FEATURE;
}

export function phaseOf(workflow: WorkflowSummary, id: string): PhaseSummary {
  return workflow.phases.find((candidate) => candidate.id === id) ?? phase(id, id, 'person', 'ready');
}
