import type { ActivityView, ChatView, MeResponse, SettingsResponse } from '../../../../src/api/contract.ts';
import { hoursAgo, minutesAgo, WORKFLOWS } from './workflows.ts';

export const ME: MeResponse = {
  user: { id: 'local', email: 'local@devyard', name: 'Local developer' },
  authMode: 'off',
  teams: [
    { organization: 'acme', organizationName: 'Acme', team: 'web', teamName: 'Acme Web', role: 'owner' },
    { organization: 'acme', organizationName: 'Acme', team: 'api', teamName: 'Acme API', role: 'member' },
  ],
};

export function seedSettings(): SettingsResponse {
  return {
    agent: { profile: 'claude', model: 'claude-opus-5-5', effort: 'medium' },
    fallback: { model: null, effort: null },
    profiles: [
      {
        name: 'claude',
        provider: 'claude-code',
        models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
        efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        available: true,
        canLogIn: false,
      },
      {
        name: 'openai',
        provider: 'openai',
        models: ['gpt-5.6-terra', 'gpt-5.6-luna'],
        efforts: ['low', 'medium', 'high'],
        available: true,
        canLogIn: false,
      },
      {
        name: 'anthropic',
        provider: 'anthropic',
        models: ['claude-opus-5-5', 'claude-sonnet-5-5'],
        efforts: ['low', 'medium', 'high'],
        available: false,
        canLogIn: false,
      },
      {
        name: 'copilot',
        provider: 'github-copilot',
        models: ['gpt-5.6-terra'],
        efforts: ['low', 'medium', 'high'],
        available: false,
        canLogIn: true,
      },
    ],
    mcpServers: [{ name: 'tracker', loggedIn: false }],
    parallelItems: 2,
    sandbox: {
      kind: 'host',
      warnings: [
        'Agents and gate commands run on this machine as you, without a container.',
        'The agent runs its tools (bash, write, edit) without asking for permission.',
      ],
    },
    sources: [
      {
        id: 'source-linear',
        kind: 'linear',
        name: 'Linear',
        watches: [
          {
            id: 'watch-backlog',
            name: 'Web backlog',
            workflow: 'feature',
            autoAccept: false,
            enabled: true,
            filter: { team: 'ACME', status: ['Backlog', 'Todo'] },
            lastPolledAt: minutesAgo(6),
          },
          {
            id: 'watch-bugs',
            name: 'Web bugs',
            workflow: 'bugfix',
            autoAccept: true,
            enabled: true,
            filter: { team: 'ACME', label: 'bug', status: ['Todo'] },
            lastPolledAt: minutesAgo(6),
          },
          {
            id: 'watch-api',
            name: 'Shared frontend chores',
            workflow: 'chore',
            autoAccept: false,
            enabled: false,
            filter: { team: 'API', label: 'shared' },
            lastPolledAt: hoursAgo(72),
          },
        ],
      },
      { id: 'source-manual', kind: 'manual', name: 'Started on the page', watches: [] },
    ],
    triggers: [
      {
        id: 'weekly-dependencies',
        name: 'Weekly dependency check',
        kind: 'schedule',
        workflow: 'chore',
        enabled: true,
        reachable: true,
        config: { cron: '0 9 * * 1', timeZone: 'Europe/Berlin' },
        lastFiredAt: hoursAgo(50),
        lastPolledAt: null,
        lastEventAt: hoursAgo(50),
        problem: '',
      },
      {
        id: 'crashes',
        name: 'Crashes from the error tracker',
        kind: 'webhook',
        workflow: 'bugfix',
        enabled: true,
        reachable: false,
        config: { secretEnv: 'DEVYARD_HOOK_SECRET_CRASHES' },
        lastFiredAt: null,
        lastPolledAt: null,
        lastEventAt: null,
        problem: '',
      },
      {
        id: 'pull-request-feedback',
        name: 'Failed checks and requested changes',
        kind: 'pull-request',
        workflow: '',
        enabled: true,
        reachable: true,
        config: { events: ['checks-failed', 'changes-requested'], from: ['code-review'], to: 'building' },
        lastFiredAt: null,
        lastPolledAt: minutesAgo(3),
        lastEventAt: hoursAgo(5),
        problem: '',
      },
    ],
    workflows: WORKFLOWS,
    links: [
      { label: 'Team docs', url: 'https://github.com/acme/acme-web/tree/main/docs' },
      { label: 'Linear board', url: 'https://linear.app/acme/team/ACME/active' },
    ],
  };
}

export function seedChats(): Map<string, ChatView> {
  return new Map([
    [
      'ACME-174',
      {
        scope: 'ACME-174',
        running: false,
        stoppable: false,
        messages: [
          { role: 'person', text: 'Summarize the decisions so far', at: hoursAgo(20), proposal: null, attachments: [] },
          {
            role: 'agent',
            text: 'The item has **13 decisions**: 5 answered by you (control, first visit, memory scope, screen scope, colors) and 8 assumed.\n\n- 010 uses the dark theme of react-admin.\n- 016 keeps portal mode light.\n- 020 stores the choice browser-wide.\n- 021 keeps the theme after a logout.',
            at: hoursAgo(20),
            proposal: null,
            attachments: [],
          },
        ],
      },
    ],
  ]);
}

export function seedActivity(): ActivityView[] {
  return [
    {
      id: 'n3',
      itemKey: 'ACME-177',
      itemTitle: 'Upgrade react-admin to 5.7',
      kind: 'waiting',
      text: 'is ready for code review',
      read: false,
      createdAt: hoursAgo(0.3),
    },
    {
      id: 'n2',
      itemKey: 'ACME-178',
      itemTitle: 'Saved personal views for dashboards',
      kind: 'waiting',
      text: 'is ready for spec review',
      read: false,
      createdAt: hoursAgo(2.1),
    },
    {
      id: 'n1',
      itemKey: 'ACME-174',
      itemTitle: 'Dark mode toggle for acme-web in standalone mode',
      kind: 'failed',
      text: 'building failed (rate-limit): the model API refused the request',
      read: true,
      createdAt: hoursAgo(26.5),
    },
  ];
}
