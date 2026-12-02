import type { Workflow } from '../domain/workflow.ts';

export function promptFileOfPhase(workflow: Workflow | undefined, phaseId: string): string {
  const phase = workflow?.phases.find((candidate) => candidate.id === phaseId);
  if (phase?.kind === 'agent') {
    return phase.prompt;
  }
  return workflow?.sideSteps.find((sideStep) => sideStep.id === phaseId)?.prompt ?? '';
}
