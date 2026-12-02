import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';
import { After, Before, DataTable, Given, QuickPickleWorld, setWorldConstructor, Then, When } from 'quickpickle';
import { expect } from 'vite-plus/test';
import { Devyard, until } from '../driver/devyard.ts';
import type { ScenarioRow } from '../driver/devyard.ts';

class DevyardWorld extends QuickPickleWorld {
  devyard: Devyard = Devyard.create();
  workflow = 'delivery';
  keys = new Map<string, string>();
  current = '';
  running = false;
  browser: Browser | null = null;
  page: Page | null = null;

  openPage(): Page {
    if (this.page === null) {
      throw new Error('the scenario opened no page of the web app');
    }
    return this.page;
  }

  async started(): Promise<Devyard> {
    if (!this.running) {
      await this.devyard.start();
      this.running = true;
    }
    return this.devyard;
  }

  keyOf(alias: string): string {
    this.current = alias;
    const key = this.keys.get(alias);
    if (key === undefined) {
      throw new Error(`the scenario has no item ${alias}`);
    }
    return key;
  }
}

setWorldConstructor(DevyardWorld);

const yes = (value: string | undefined): boolean => value === 'yes';

Before(async (world: DevyardWorld) => {
  if (world.tagsMatch(['@ui']) !== null && process.env['E2E_UI'] !== '1') {
    world.context.skip('a scenario of the web app runs with pnpm test:e2e:ui');
  }
  world.context.onTestFailed(() => {
    console.error(`\n--- ${world.info.scenario}, at: ${world.info.step ?? ''} (line ${world.info.line ?? '?'})`);
    console.error(`--- the server log:\n${world.devyard.serverLog().split('\n').slice(-40).join('\n')}`);
    console.error(`--- the step folders:\n${world.devyard.stepFolders().join('\n')}`);
  });
});

After(async (world: DevyardWorld) => {
  await world.browser?.close();
  await world.devyard.stop();
});

const WEB_APP = fileURLToPath(new URL('../../apps/web/dist/index.html', import.meta.url));

Given('the example team {string} with the workflow {string}', (world: DevyardWorld, _team: string, workflow: string) => {
  world.workflow = workflow;
});

Given('the fake agent reports:', (world: DevyardWorld, table: DataTable) => {
  const rows: ScenarioRow[] = table.hashes().map((row) => ({
    phase: row['phase'] ?? '',
    round: Number(row['round'] ?? '1'),
    outcome: row['outcome'] ?? '',
    asks: row['asks'] ?? '',
    writes: row['writes'] === undefined ? row['outcome'] === 'built' : yes(row['writes']),
    waits: yes(row['waits']),
    splits: row['splits'] ?? '',
    title: row['title'] ?? '',
  }));
  world.devyard.scenario(world.workflow, rows);
});

Given('the item {string} in {string}', async (world: DevyardWorld, alias: string, phase: string) => {
  const devyard = await world.started();
  const card = await devyard.createItem(`The change of ${alias}`, world.workflow);
  world.keys.set(alias, card.key);
  world.current = alias;
  expect(card.phase).toBe(phase);
});

When('Devyard works on the items', async (world: DevyardWorld) => {
  await world.started();
});

Then('{string} waits in {string}', async (world: DevyardWorld, alias: string, phase: string) => {
  await world.devyard.waitForPhase(world.keyOf(alias), phase);
});

Then('{string} waits in {string} with the question {string}', async (world: DevyardWorld, alias: string, phase: string, question: string) => {
  const item = await world.devyard.waitForPhase(world.keyOf(alias), phase);
  expect(item.questions.map((asked) => asked.question)).toContain(question);
});

When('a person answers {string} with option {string}', async (world: DevyardWorld, questionId: string, option: string) => {
  await world.devyard.act(world.keyOf(world.current), 'answer', { answers: [{ questionId, option, note: '' }] });
});

When('a person approves the spec', async (world: DevyardWorld) => {
  await world.devyard.act(world.keyOf(world.current), 'approve');
});

Then('the branch of {string} has a commit', async (world: DevyardWorld, alias: string) => {
  const item = await world.devyard.item(world.keyOf(alias));
  const log = execFileSync('git', ['log', '--format=%s', 'origin/main..HEAD'], {
    cwd: join(item.worktreeDir, 'repos', 'acme-web'),
    encoding: 'utf8',
  });
  expect(log.trim().split('\n')).toContain('Build the change');
});

Then('the gate of {string} {word} {int} time(s)', async (world: DevyardWorld, alias: string, outcome: string, times: number) => {
  const item = await world.devyard.item(world.keyOf(alias));
  expect(item.steps.filter((step) => step.kind === 'command' && step.outcome === outcome)).toHaveLength(times);
});

Then('the board sent an event for {string}', async (world: DevyardWorld, alias: string) => {
  world.keyOf(alias);
  await until('an event of the board', async () => (world.devyard.eventsSeen() > 0 ? true : undefined));
});

Then('{string} has the message {string}', async (world: DevyardWorld, alias: string, text: string) => {
  await until(`the message "${text}"`, async () => {
    const item = await world.devyard.item(world.keyOf(alias));
    return item.messages.some((message) => message.body.includes(text)) ? true : undefined;
  });
});

Given('Linear has the issue {string} {string} in {string}', (world: DevyardWorld, identifier: string, title: string, status: string) => {
  world.devyard.linearIssue(identifier, title, status);
});

Given('GitHub has the issue {string} {string}', (world: DevyardWorld, externalId: string, title: string) => {
  world.devyard.githubIssue(externalId, title);
});

Then('GitHub shows {string} with the label {string}', async (world: DevyardWorld, externalId: string, label: string) => {
  await until(`${externalId} with the label ${label} in GitHub`, async () =>
    world.devyard.githubIssueOf(externalId)?.labels.includes(label) ? true : undefined,
  );
});

Then('GitHub shows {string} assigned to {string}', async (world: DevyardWorld, externalId: string, login: string) => {
  await until(`${externalId} assigned to ${login} in GitHub`, async () =>
    world.devyard.githubIssueOf(externalId)?.assignees.join(',') === login ? true : undefined,
  );
});

Then('GitHub shows {string} closed', async (world: DevyardWorld, externalId: string) => {
  await until(`${externalId} closed in GitHub`, async () => (world.devyard.githubIssueOf(externalId)?.state === 'CLOSED' ? true : undefined));
});

Then('GitHub shows {string} without an assignee', (world: DevyardWorld, externalId: string) => {
  expect(world.devyard.githubIssueOf(externalId)?.assignees).toEqual([]);
});

Then(
  'the inbox would set the status {string} and the assignee {string} of {string}',
  async (world: DevyardWorld, status: string, assignee: string, externalId: string) => {
    const entry = (await world.devyard.refreshInbox()).entries.find((candidate) => candidate.externalId === externalId);
    expect({ status: entry?.startUpdate?.status, assignee: entry?.startUpdate?.assignee }).toEqual({ status, assignee });
  },
);

When(
  /^a person accepts "([^"]+)" into "([^"]+)" (and updates|without updating) the source$/,
  async (world: DevyardWorld, externalId: string, workflow: string, answer: string) => {
    world.workflow = workflow;
    world.keys.set(externalId, await world.devyard.accept(externalId, workflow, answer === 'and updates' ? 'apply' : 'skip'));
    world.current = externalId;
  },
);

When('a person marks {string} as done and updates the source', async (world: DevyardWorld, alias: string) => {
  await world.devyard.act(world.keyOf(alias), 'done', { sourceUpdate: 'apply' });
});

When('a person settles {string} and updates the source', async (world: DevyardWorld, alias: string) => {
  await world.devyard.archive(world.keyOf(alias), { kind: 'settled', note: '', sourceUpdate: 'apply' });
});

Then('the item of {string} has the key {string}', (world: DevyardWorld, alias: string, key: string) => {
  expect(world.keyOf(alias)).toBe(key);
});

When('a person refreshes the inbox', async (world: DevyardWorld) => {
  const devyard = await world.started();
  await devyard.refreshInbox();
});

Then('the inbox shows {string}', async (world: DevyardWorld, identifier: string) => {
  const inbox = await world.devyard.refreshInbox();
  expect(inbox.entries.map((entry) => entry.externalId)).toContain(identifier);
});

When('a person accepts {string} into {string}', async (world: DevyardWorld, identifier: string, workflow: string) => {
  world.workflow = workflow;
  world.keys.set(identifier, await world.devyard.accept(identifier, workflow));
  world.current = identifier;
});

Then('Linear shows {string} in {string}', async (world: DevyardWorld, identifier: string, status: string) => {
  await until(`${identifier} in ${status} in Linear`, async () => (world.devyard.linearStatusOf(identifier) === status ? true : undefined));
});

When('the checks of the pull request of {string} fail: {string}', async (world: DevyardWorld, alias: string, checks: string) => {
  const item = await world.devyard.item(world.keyOf(alias));
  world.devyard.pullRequest({ branch: item.branch, repository: 'acme-web', failedChecks: checks.split(',').map((check) => check.trim()) });
});

When(
  'Devyard stops hard while the agent of {string} runs {string} round {int}',
  async (world: DevyardWorld, alias: string, phase: string, round: number) => {
    world.keyOf(alias);
    await until(`the agent of ${phase} round ${round}`, async () => world.devyard.agentPid(world.workflow, phase, round));
    await world.devyard.crash();
    world.running = false;
  },
);

When(
  'Devyard stops while the agent of {string} runs {string} round {int}',
  async (world: DevyardWorld, alias: string, phase: string, round: number) => {
    world.keyOf(alias);
    await until(`the agent of ${phase} round ${round}`, async () => world.devyard.agentPid(world.workflow, phase, round));
    await world.devyard.stop();
    world.running = false;
  },
);

When('the agent of {string} round {int} finishes', (world: DevyardWorld, phase: string, round: number) => {
  world.devyard.releaseAgent(world.workflow, phase, round);
});

Then('{string} ran {int} {string} step(s)', async (world: DevyardWorld, alias: string, count: number, phase: string) => {
  const item = await world.devyard.item(world.keyOf(alias));
  expect(item.steps.filter((step) => step.phase === phase)).toHaveLength(count);
});

When('Devyard starts again', async (world: DevyardWorld) => {
  await world.started();
});

Given('a person opens {string} in the web app', async (world: DevyardWorld, alias: string) => {
  if (!existsSync(WEB_APP)) {
    throw new Error('the web app is not built: run pnpm build:web first');
  }
  const key = world.keyOf(alias);
  world.browser = await chromium.launch();
  world.page = await world.browser.newPage();
  await world.page.goto(world.devyard.url(`/acme/web/items/${key}`));
});

When('the person clicks {string}', async (world: DevyardWorld, label: string) => {
  await world.openPage().getByRole('button', { name: label }).click();
});

Then('the web app shows {string} in {string}', async (world: DevyardWorld, alias: string, phaseTitle: string) => {
  world.keyOf(alias);
  await world.openPage().getByText(phaseTitle, { exact: true }).first().waitFor({ timeout: 30_000 });
});

When('a person splits {string} with the comment {string}', async (world: DevyardWorld, alias: string, comment: string) => {
  await world.devyard.post(`/items/${world.keyOf(alias)}/split`, { comment });
});

Then('{string} proposes the items {string}', async (world: DevyardWorld, alias: string, titles: string) => {
  const key = world.keyOf(alias);
  const item = await until(`${alias} to propose a split`, async () => {
    const detail = await world.devyard.item(key);
    return detail.proposedSplit === null ? undefined : detail;
  });
  expect(item.proposedSplit?.children.map((child) => child.title)).toEqual(titles.split(', '));
});

When('a person creates the proposed items of {string}', async (world: DevyardWorld, alias: string) => {
  const key = world.keyOf(alias);
  const item = await world.devyard.item(key);
  await world.devyard.post(`/items/${key}/split/approve`, { children: item.proposedSplit?.children ?? [] });
});

Then('{string} is split into {string}', async (world: DevyardWorld, alias: string, keys: string) => {
  const item = await world.devyard.item(world.keyOf(alias));
  expect(item.splitInto.map((child) => child.key)).toEqual(keys.split(', '));
  keys.split(', ').forEach((key) => world.keys.set(key, key));
});

When('a person settles {string}', async (world: DevyardWorld, alias: string) => {
  await world.devyard.archive(world.keyOf(alias), { kind: 'settled', note: '' });
});

When(
  'a person merges {string} into {string} with the comment {string}',
  async (world: DevyardWorld, other: string, into: string, comment: string) => {
    const target = world.keyOf(into);
    await world.devyard.post('/items/merge', { keys: [target, world.keyOf(other)], into: target, comment });
  },
);

Then('{string} is archived as merged into {string}', async (world: DevyardWorld, alias: string, into: string) => {
  const item = await world.devyard.item(world.keyOf(alias));
  expect(item.archived?.note).toBe(`Merged into ${world.keyOf(into)}`);
});

Then('{string} gets the title {string}', async (world: DevyardWorld, alias: string, title: string) => {
  const key = world.keyOf(alias);
  await until(`${alias} to get the title ${title}`, async () => ((await world.devyard.item(key)).title === title ? true : undefined));
});

When('a person writes {string} to the agent of {string}', async (world: DevyardWorld, text: string, alias: string) => {
  await world.devyard.post(`/items/${world.keyOf(alias)}/conversation`, { text, attachments: [] });
});

When('a person takes the action {string} on {string}', async (world: DevyardWorld, action: string, alias: string) => {
  await world.devyard.act(world.keyOf(alias), action);
});

Then('the worktree of {string} keeps the record {string}', async (world: DevyardWorld, alias: string, line: string) => {
  const item = await world.devyard.item(world.keyOf(alias));
  expect(readFileSync(join(item.worktreeDir, '.devyard', 'session-record.md'), 'utf8')).toContain(line);
});

When('the person sends {string} to the agent', async (world: DevyardWorld, text: string) => {
  const page = world.openPage();
  await page.getByPlaceholder('Tell the agent what to change, or what you see').fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
});

Then('the web app shows the answer {string}', async (world: DevyardWorld, text: string) => {
  await world.openPage().getByText(text).first().waitFor({ timeout: 30_000 });
});

Then('the web app shows the latest answer {string} above the composer', async (world: DevyardWorld, text: string) => {
  const page = world.openPage();
  const viewportHeight = page.viewportSize()?.height ?? 0;
  await until(`the answer ${text} and the composer in view`, async () => {
    const answer = await page.getByText(text).last().boundingBox();
    const composer = await page.getByPlaceholder('Tell the agent what to change, or what you see').boundingBox();
    if (!answer || !composer) return undefined;
    return answer.y >= 0 && answer.y + answer.height <= composer.y && composer.y + composer.height <= viewportHeight ? true : undefined;
  });
});
