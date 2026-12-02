import { readFileSync } from 'node:fs';
import { z } from 'zod';

export interface SentRequest {
  method: string;
  path: string;
  body: unknown;
}

export function recordedAnswersOf(file: string): Record<string, unknown> {
  return z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')));
}

export function recordedAsana(answers: Record<string, unknown>, sent: SentRequest[] = []) {
  return async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace('/api/1.0', '');
    sent.push({ method: init.method ?? 'GET', path, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const answer = answers[`${init.method ?? 'GET'} ${path}`] ?? answers[path];
    return answer === undefined ? Response.json({ errors: [{ message: 'Not Found' }] }, { status: 404 }) : Response.json(answer);
  };
}
