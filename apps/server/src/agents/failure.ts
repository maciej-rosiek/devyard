import type { FailureClass } from '../domain/steps.ts';

export interface ProcessExit {
  exitCode: number;
  started: boolean;
  timedOut: boolean;
}

const ERROR_TEXT_LENGTH = 200;

const PATTERNS: [FailureClass, RegExp][] = [
  ['runtime', /is not installed|has no model\b|refused the model\b/i],
  ['provider', /^(?=[\s\S]*\b403\b)(?=[\s\S]*(attention required|cloudflare|cf-ray))/i],
  [
    'auth',
    /\b(401|403)\b|unauthori[sz]ed|authenticat|not logged in|please run \/login|log ?in again|invalid api key|invalid x-api-key|token (has )?expired|expired token|forbidden/i,
  ],
  ['rate-limit', /\b429\b|rate.?limit|too many requests|usage limit|plan limit|usage credits|quota/i],
  [
    'provider',
    /\b5\d\d\b|overloaded|internal server error|service unavailable|bad gateway|gateway timeout|ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|socket hang up|fetch failed|network error|stream disconnected|connection lost|stream ended|incomplete .*upstream response/i,
  ],
];

export function failureOf(exit: ProcessExit, failed: boolean, errors: string[]): FailureClass | null {
  if (!exit.started) {
    return 'runtime';
  }
  if (exit.timedOut) {
    return 'timeout';
  }
  if (exit.exitCode === 0 && !failed) {
    return null;
  }
  const text = errors.join('\n');
  return PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? 'agent';
}

export function errorTextOf(errors: string[]): string {
  const line = errors.map(plainTextOf).findLast((candidate) => candidate !== '') ?? '';
  return line.length > ERROR_TEXT_LENGTH ? `${line.slice(0, ERROR_TEXT_LENGTH - 3)}...` : line;
}

function plainTextOf(error: string): string {
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(error)?.[1];
  const withoutPage = title === undefined ? error : error.replace(/<!doctype[\s\S]*$|<html[\s\S]*$/i, title);
  return withoutPage
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
