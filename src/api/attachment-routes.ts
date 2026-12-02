import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AttachmentRefused, isInlineMedia } from '../attachments/index.ts';
import type { UploadedFile } from '../attachments/index.ts';
import type { Attachment } from '../domain/attachments.ts';
import { errorMessage } from '../shared/errors.ts';
import { attachmentView } from './attachment-views.ts';
import type { AttachmentView } from './contract.ts';
import type { ApiDeps } from './deps.ts';
import { notFound } from './tenancy.ts';
import type { TeamEnv } from './tenancy.ts';

const FILES_FIELD = 'files';
const ITEM_FIELD = 'item';

export function attachmentRoutes(deps: ApiDeps): Hono<TeamEnv> {
  const { store, attachments } = deps;
  const routes = new Hono<TeamEnv>();

  routes.post('/attachments', async (c) => {
    const team = c.get('team');
    const body = await c.req.parseBody({ all: true }).catch(() => {
      throw new HTTPException(400, { message: 'The body must be multipart form data.' });
    });
    const files = [body[FILES_FIELD]].flat().filter((value): value is File => value instanceof File);
    if (files.length === 0) {
      throw new HTTPException(400, { message: `Send one or more files in the field "${FILES_FIELD}".` });
    }
    const itemKey = body[ITEM_FIELD];
    const item =
      typeof itemKey === 'string' && itemKey !== '' ? ((await store.work.itemByKey(team.id, itemKey)) ?? notFound(`The item ${itemKey}`)) : null;
    const uploads: UploadedFile[] = files.map((file) => ({ name: file.name, mediaType: file.type, content: file }));
    const saved = await refusedAsBadRequest(attachments.upload(team, c.get('user').id, uploads, item));
    const views: AttachmentView[] = saved.map((attachment) => attachmentView(c.get('teamRef'), attachment));
    return c.json(views, 201);
  });

  routes.get('/attachments/:attachment', async (c) => {
    const attachment = (await attachments.ofTeam(c.get('team'), c.req.param('attachment'))) ?? notFound('The attachment');
    return attachmentResponse(attachment);
  });

  return routes;
}

export async function usableAttachments(
  c: Context<TeamEnv>,
  deps: Pick<ApiDeps, 'attachments'>,
  ids: string[] | undefined,
  itemId: string | null,
): Promise<Attachment[]> {
  return ids === undefined || ids.length === 0 ? [] : refusedAsBadRequest(deps.attachments.usable(c.get('team'), ids, itemId));
}

async function refusedAsBadRequest<T>(command: Promise<T>): Promise<T> {
  try {
    return await command;
  } catch (error) {
    if (error instanceof AttachmentRefused) {
      throw new HTTPException(400, { message: errorMessage(error) });
    }
    throw error;
  }
}

function attachmentResponse(attachment: Attachment): Response {
  const bytes = (() => {
    try {
      return readFileSync(attachment.path);
    } catch {
      return notFound('The file of the attachment');
    }
  })();
  const disposition = isInlineMedia(attachment.mediaType) ? 'inline' : 'attachment';
  return new Response(bytes, {
    headers: {
      'content-type': attachment.mediaType,
      'content-length': String(bytes.byteLength),
      'content-disposition': `${disposition}; filename="${attachment.name}"`,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}
