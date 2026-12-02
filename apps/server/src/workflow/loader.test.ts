import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import { parseWorkflow, loadWorkflows } from './loader.ts';

const seedWorkflows = fileURLToPath(new URL('../../../../example/teams/web/workflows', import.meta.url));

describe('workflow loader', () => {
  it('loads the workflows of the example team', () => {
    // given
    const dir = seedWorkflows;

    // when
    const workflows = loadWorkflows(dir);

    // then
    expect(workflows.map((workflow) => [workflow.name, workflow.start])).toEqual([
      ['delivery', 'ready'],
      ['discovery', 'ready'],
      ['mocks', 'ready'],
      ['triage', 'ready'],
    ]);
    const delivery = workflows.find((workflow) => workflow.name === 'delivery');
    expect(delivery?.phases.map((phase) => phase.id)).toEqual([
      'ready',
      'specifying',
      'adopting',
      'needs-input',
      'needs-session',
      'spec-review',
      'building',
      'gate',
      'reviewing',
      'code-review',
      'done',
    ]);
    expect(delivery?.takeOver).toBe('adopting');
    const shaping = workflows.find((workflow) => workflow.name === 'discovery')?.phases.find((phase) => phase.id === 'shaping');
    expect(shaping?.kind === 'interactive' ? shaping.actions.map((action) => action.description !== '') : []).toEqual([true, true]);
  });

  it('names the file and the path of each broken reference', () => {
    // given
    const text = [
      'name: broken',
      'title: Broken',
      'start: missing',
      'phases:',
      '  - { id: asking, kind: person, title: Asking, lane: waiting, actions: [{ id: go, label: Go, to: nowhere, runs: publish }] }',
    ].join('\n');

    // when
    const parse = () => parseWorkflow(text, 'broken.yaml');

    // then
    expect(parse).toThrow(
      [
        'broken.yaml:',
        "  start: 'missing' is not a phase of the workflow",
        "  phases.0 (asking).actions.0 (go).to: 'nowhere' is not a phase of the workflow",
        "  phases.0 (asking).actions.0 (go).runs: 'publish' is not a side step of the workflow",
        '  phases: the workflow needs a done phase, or an action that hands the item to another workflow',
      ].join('\n'),
    );
  });
});
