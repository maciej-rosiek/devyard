import { z } from 'zod';

const LINEAR_API_URL = 'https://api.linear.app/graphql';
const REQUEST_TIMEOUT_MS = 30_000;

const responseSchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

export class LinearError extends Error {
  readonly notFound: boolean;

  constructor(message: string, notFound: boolean) {
    super(message);
    this.notFound = notFound;
  }
}

export type FetchFunction = (url: string, init: RequestInit) => Promise<Response>;

export interface LinearGraphql {
  request<T extends z.ZodType>(query: string, variables: Record<string, unknown>, schema: T): Promise<z.output<T>>;
}

export function linearGraphql(apiKey: string, fetchFunction: FetchFunction = fetch): LinearGraphql {
  return {
    async request(query, variables, schema) {
      const response = await fetchFunction(LINEAR_API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: apiKey },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 401) {
        throw new LinearError('Linear refused the API key (HTTP 401)', false);
      }
      const body = responseSchema.parse(await response.json());
      const errors = body.errors ?? [];
      if (errors.length > 0) {
        const messages = errors.map((error) => error.message);
        throw new LinearError(
          `Linear answered: ${messages.join('; ')}`,
          messages.every((message) => message.startsWith('Entity not found')),
        );
      }
      if (!response.ok) {
        throw new LinearError(`Linear answered with HTTP ${response.status}`, false);
      }
      return schema.parse(body.data);
    },
  };
}
