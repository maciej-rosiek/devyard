import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { openStore } from '../store/index.ts';
import { newTestItem, newTestStep, seedTestTeam } from '../store/testing.ts';
import { previousAgentStep, writeContract } from './contract-files.ts';

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('the files of the agent', () => {
  it('give the next step the message of the agent step before it', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    await seedTestTeam(store);
    const item = await store.work.createItem(newTestItem('ACME-1'));
    await store.steps.startStep(newTestStep(item.id, { name: '01-build', phase: 'building', state: 'finished', outcome: 'built' }));
    await store.steps.startStep(
      newTestStep(item.id, {
        name: '02-review',
        phase: 'reviewing',
        state: 'finished',
        outcome: 'blocking',
        reviewPoints: ['[blocking] src/cart.ts:12: the total skips the discount'],
        message: 'Apply the discount before the total.',
      }),
    );
    await store.steps.startStep(newTestStep(item.id, { name: '03-gate', phase: 'gate', kind: 'command', state: 'finished', outcome: 'passed' }));
    const worktree = mkdtempSync(join(tmpdir(), 'devyard-contract-'));
    dirs.push(worktree);

    // when
    const contractDir = writeContract(worktree, {
      item,
      environment: '',
      sessionRecord: '',
      sourceUrl: '',
      sourceComments: [],
      messages: [],
      gateLog: '',
      previousStep: previousAgentStep(await store.steps.steps(item.id)),
      attachments: [],
    });

    // then
    const previous = readFileSync(join(contractDir, 'previous-step.md'), 'utf8');
    expect(previous).toContain('# Previous step: 02-review');
    expect(previous).toContain('Outcome: blocking');
    expect(previous).toContain('- [blocking] src/cart.ts:12: the total skips the discount');
    expect(previous).toContain('Apply the discount before the total.');
    await store.close();
  });

  it('item.md lists the comments of the source issue after the description', () => {
    // given
    const worktree = mkdtempSync(join(tmpdir(), 'devyard-contract-'));
    dirs.push(worktree);
    const comment = { author: 'grace', createdAt: '2026-11-12T09:00:00Z', body: 'The export must keep the filters.', url: '' };

    // when
    const contractDir = writeContract(worktree, {
      item: { ...newTestItem('ACME-7', { description: 'Export the report as CSV.' }), id: 'item-7', createdAt: '', updatedAt: '' },
      environment: '',
      sessionRecord: '',
      sourceUrl: '',
      sourceComments: [comment],
      messages: [],
      gateLog: '',
      previousStep: null,
      attachments: [],
    });

    // then
    expect(readFileSync(join(contractDir, 'item.md'), 'utf8')).toContain(
      'Export the report as CSV.\n\n## Comments on the issue\n\n### grace, 2026-11-12T09:00:00Z\n\nThe export must keep the filters.',
    );
  });

  it('copy the attachments of a message into the worktree and list them in thread.md', async () => {
    // given
    const store = await openStore('sqlite::memory:');
    await seedTestTeam(store);
    const item = await store.work.createItem(newTestItem('ACME-2'));
    const message = await store.work.postMessage({
      itemId: item.id,
      author: 'person',
      userId: 'local',
      body: 'The header looks wrong, see the screenshot.',
    });
    const uploads = mkdtempSync(join(tmpdir(), 'devyard-upload-'));
    const worktree = mkdtempSync(join(tmpdir(), 'devyard-contract-'));
    dirs.push(uploads, worktree);
    writeFileSync(join(uploads, 'screenshot.png'), new Uint8Array(2048));
    const attachment = {
      id: 'a-1',
      teamId: item.teamId,
      itemId: item.id,
      messageId: message.id,
      chat: null,
      name: 'screenshot.png',
      mediaType: 'image/png',
      size: 2048,
      path: join(uploads, 'screenshot.png'),
      createdBy: 'local',
      createdAt: message.createdAt,
    };

    // when
    const contractDir = writeContract(worktree, {
      item,
      environment: '',
      sessionRecord: '',
      sourceUrl: '',
      sourceComments: [],
      messages: [message],
      gateLog: '',
      previousStep: null,
      attachments: [attachment],
    });

    // then
    const thread = readFileSync(join(contractDir, 'thread.md'), 'utf8');
    expect(thread).toContain('Read each listed file before you act on the message');
    expect(thread).toContain(`- .devyard/attachments/${message.id}/screenshot.png (image/png, 2 KB)`);
    expect(existsSync(join(worktree, '.devyard', 'attachments', message.id, 'screenshot.png'))).toBe(true);
    await store.close();
  });
});
