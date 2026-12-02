import { describe, expect, it } from 'vite-plus/test';
import { itemChatContext } from './context.ts';

describe('item chat context', () => {
  it('names the files that a person attached to a thread message', () => {
    // given
    const item = {
      key: 'ACME-7',
      title: 'Fix the header',
      description: 'The header overlaps the menu.',
      workflow: { title: 'Delivery' },
      phase: { id: 'code-review', title: 'Code review' },
      repositories: ['acme-web'],
      branch: 'feat/acme-7-fix-the-header',
      worktreeDir: '/work/acme-7',
      source: null,
      messages: [{ id: 'message-1', createdAt: '2026-11-12T10:00:00.000Z', author: 'person' as const, body: 'Still wrong, see the screenshot.' }],
      attachments: [{ messageId: 'message-1', path: '/runs/acme/web/ACME-7/attachments/a1/screenshot.png', mediaType: 'image/png', size: 2048 }],
    };

    // when
    const context = itemChatContext(item, []);

    // then
    expect(context).toContain(
      'Still wrong, see the screenshot.\n\nAttachments:\n\n- /runs/acme/web/ACME-7/attachments/a1/screenshot.png (image/png, 2 KB)',
    );
    expect(context).toContain('Attachments are files that a person added');
  });
});
