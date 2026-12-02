import { z } from 'zod';

const REQUEST_TIMEOUT_MS = 30_000;
const PAGE_SIZE = 100;

const errorBodySchema = z.object({ errors: z.array(z.object({ message: z.string() })).optional() });

const pageSchema = z.object({
  data: z.array(z.unknown()),
  next_page: z.object({ offset: z.string() }).nullish(),
});

const objectSchema = z.object({ data: z.unknown() });

export type FetchFunction = (url: string, init: RequestInit) => Promise<Response>;

export class AsanaError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type Query = Record<string, string>;

export interface AsanaRest {
  get<T extends z.ZodType>(path: string, fields: string[], schema: T, query?: Query): Promise<z.output<T>>;
  list<T extends z.ZodType>(path: string, fields: string[], schema: T, query?: Query): Promise<z.output<T>[]>;
  put(path: string, data: Record<string, unknown>): Promise<void>;
  post(path: string, data: Record<string, unknown>): Promise<void>;
}

export function asanaRest(apiUrl: string, token: string, fetchFunction: FetchFunction): AsanaRest {
  function urlOf(path: string, fields: string[], query: Query): string {
    const parameters = new URLSearchParams({ ...query, ...(fields.length > 0 ? { opt_fields: fields.join(',') } : {}) }).toString();
    return `${apiUrl}${path}${parameters === '' ? '' : `?${parameters}`}`;
  }

  async function call(method: string, url: string, body: Record<string, unknown> | undefined): Promise<unknown> {
    const response = await fetchFunction(url, {
      method,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify({ data: body }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const responseText = await response.text();
    const json: unknown = responseText === '' ? {} : JSON.parse(responseText);
    if (!response.ok) {
      const errors = errorBodySchema.safeParse(json).data?.errors ?? [];
      const detail = errors.map((error) => error.message).join('; ') || responseText.slice(0, 200);
      throw new AsanaError(`Asana answered ${method} ${new URL(url).pathname} with HTTP ${response.status}: ${detail}`, response.status);
    }
    return json;
  }

  return {
    async get(path, fields, schema, query = {}) {
      const { data } = objectSchema.parse(await call('GET', urlOf(path, fields, query), undefined));
      return schema.parse(data);
    },

    async list(path, fields, schema, query = {}) {
      const items: z.output<typeof schema>[] = [];
      let offset: string | undefined;
      do {
        const pageQuery: Query = { ...query, limit: String(PAGE_SIZE), ...(offset === undefined ? {} : { offset }) };
        const page = pageSchema.parse(await call('GET', urlOf(path, fields, pageQuery), undefined));
        items.push(...page.data.map((entry) => schema.parse(entry)));
        offset = page.next_page?.offset;
      } while (offset !== undefined);
      return items;
    },

    async put(path, data) {
      await call('PUT', urlOf(path, [], {}), data);
    },

    async post(path, data) {
      await call('POST', urlOf(path, [], {}), data);
    },
  };
}
