import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Move, Phase, Workflow } from '../domain/workflow.ts';
import { workflowSchema } from './schema.ts';
import { errorMessage } from '../shared/errors.ts';

class WorkflowError extends Error {}

export function loadWorkflows(dir: string): Workflow[] {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.yaml'))
    .sort();
  const workflows = files.map((name) => loadWorkflow(join(dir, name)));
  const problems = [...duplicateNames(workflows), ...workflows.flatMap((workflow) => unknownWorkflowTargets(workflow, workflows))];
  if (problems.length > 0) {
    throw new WorkflowError(`${dir}:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  }
  return workflows;
}

export function loadWorkflow(file: string): Workflow {
  return parseWorkflow(readFileSync(file, 'utf8'), file);
}

export function parseWorkflow(text: string, file: string): Workflow {
  const document = parseYaml(text, file);
  const parsed = workflowSchema.safeParse(document);
  if (!parsed.success) {
    throw new WorkflowError(`${file}:\n${parsed.error.issues.map((issue) => `  ${pathOf(issue.path)}: ${issue.message}`).join('\n')}`);
  }
  const workflow: Workflow = parsed.data;
  const problems = graphProblems(workflow);
  if (problems.length > 0) {
    throw new WorkflowError(`${file}:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  }
  return workflow;
}

function parseYaml(text: string, file: string): unknown {
  try {
    const document: unknown = parse(text);
    return document;
  } catch (error) {
    throw new WorkflowError(`${file}: not valid YAML: ${errorMessage(error)}`);
  }
}

function pathOf(path: readonly PropertyKey[]): string {
  return path.length === 0 ? '(root)' : path.map(String).join('.');
}

function graphProblems(workflow: Workflow): string[] {
  const phaseIds = new Set(workflow.phases.map((phase) => phase.id));
  const sideStepIds = new Set(workflow.sideSteps.map((sideStep) => sideStep.id));
  const problems: string[] = [];
  const requirePhase = (id: string | null, where: string): void => {
    if (id !== null && !phaseIds.has(id)) {
      problems.push(`${where}: '${id}' is not a phase of the workflow`);
    }
  };
  const requireMove = (move: Move, where: string): void => {
    requirePhase(move.to, `${where}.to`);
    requirePhase(move.fallback, `${where}.fallback`);
  };

  requirePhase(workflow.start, 'start');
  requirePhase(workflow.takeOver, 'takeOver');
  if (workflow.takeOver !== null && workflow.phases.some((phase) => phase.id === workflow.takeOver && phase.kind !== 'agent')) {
    problems.push(`takeOver: '${workflow.takeOver}' is not an agent phase`);
  }
  workflow.phases.forEach((phase, index) => {
    const where = `phases.${index} (${phase.id})`;
    if (workflow.phases.findIndex((other) => other.id === phase.id) !== index) {
      problems.push(`${where}: the phase id is used twice`);
    }
    phaseTargets(phase).forEach(({ move, at }) => requireMove(move, `${where}.${at}`));
    if (phase.kind === 'agent') {
      requirePhase(phase.otherwise, `${where}.otherwise`);
    }
    if (phase.kind === 'person') {
      requirePhase(phase.onMessage, `${where}.onMessage`);
      phase.actions.forEach((action, actionIndex) => {
        const at = `${where}.actions.${actionIndex} (${action.id})`;
        requirePhase(action.to, `${at}.to`);
        if (action.runs !== null && !sideStepIds.has(action.runs)) {
          problems.push(`${at}.runs: '${action.runs}' is not a side step of the workflow`);
        }
        if (action.to === null && action.runs === null && (action.workflow ?? null) === null && phase.onMessage === null) {
          problems.push(`${at}: the action moves nothing, runs nothing and the phase has no onMessage`);
        }
      });
    }
    if (phase.kind === 'interactive') {
      phase.actions.forEach((action, actionIndex) => {
        const at = `${where}.actions.${actionIndex} (${action.id})`;
        requirePhase(action.to, `${at}.to`);
        if (action.runs !== null || (action.to === null && (action.workflow ?? null) === null)) {
          problems.push(`${at}: an action of an interactive phase moves the item: give it a to or a workflow, and no runs`);
        }
      });
    }
  });
  const handsOver = workflow.phases.some(
    (phase) => (phase.kind === 'person' || phase.kind === 'interactive') && phase.actions.some((action) => (action.workflow ?? null) !== null),
  );
  if (!handsOver && !workflow.phases.some((phase) => phase.kind === 'done')) {
    problems.push('phases: the workflow needs a done phase, or an action that hands the item to another workflow');
  }
  return problems;
}

function phaseTargets(phase: Phase): { move: Move; at: string }[] {
  switch (phase.kind) {
    case 'agent':
      return Object.entries(phase.outcomes).map(([outcome, move]) => ({
        move,
        at: `outcomes.${outcome}`,
      }));
    case 'command':
      return [
        { move: phase.onPass, at: 'onPass' },
        { move: phase.onFail, at: 'onFail' },
      ];
    default:
      return [];
  }
}

function duplicateNames(workflows: Workflow[]): string[] {
  return workflows
    .filter((workflow, index) => workflows.findIndex((other) => other.name === workflow.name) !== index)
    .map((workflow) => `the workflow name '${workflow.name}' is used twice`);
}

function unknownWorkflowTargets(workflow: Workflow, workflows: Workflow[]): string[] {
  return workflow.phases.flatMap((phase) =>
    phase.kind === 'person' || phase.kind === 'interactive'
      ? phase.actions
          .filter((action) => action.workflow && !workflows.some((other) => other.name === action.workflow))
          .map((action) => `${workflow.name}: phases.${phase.id}.actions.${action.id}.workflow: '${action.workflow}' is not a workflow of the team`)
      : [],
  );
}
