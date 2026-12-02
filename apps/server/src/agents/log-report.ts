import { z } from 'zod';
import type { ModelUsage, PricedUsage } from '../ports/runtime.ts';

export const toolInputSchema = z.record(z.string(), z.unknown()).catch({});

export interface LogReport {
  usage: ModelUsage[];
  turns: number | null;
  errors: string[];
  failed: boolean;
}

export interface LogFormat {
  report(text: string): LogReport;
  describe(event: Record<string, unknown>): string[];
  sessionKeys: string[];
}

export function pricedByReport(usage: ModelUsage): PricedUsage {
  return { ...usage, costSource: usage.costUsd === null ? 'unknown' : 'reported' };
}

export function sumByModel(entries: ModelUsage[]): ModelUsage[] {
  const byModel = new Map<string, ModelUsage>();
  for (const entry of entries) {
    const known = byModel.get(entry.model);
    byModel.set(entry.model, known ? addUsage(known, entry) : entry);
  }
  return [...byModel.values()];
}

function sumOrNull(values: (number | null | undefined)[]): number | null {
  const present = values.filter((value): value is number => typeof value === 'number');
  return present.length === 0 ? null : present.reduce((total, value) => total + value, 0);
}

export function firstLine(text: unknown): string[] {
  const line = typeof text === 'string' ? text.trim().split('\n')[0]?.trim() : '';
  return line ? [line] : [];
}

export function toolLine(name: string, input: Record<string, unknown>, detailKeys: string[]): string {
  const detail = detailKeys.map((key) => input[key]).find((value): value is string => typeof value === 'string' && value.trim() !== '');
  return `${name}: ${(detail ?? '').split('\n')[0]}`;
}

export function parsed<T>(schema: z.ZodType<T>, value: unknown): T[] {
  const result = schema.safeParse(value);
  return result.success ? [result.data] : [];
}

function addUsage(first: ModelUsage, second: ModelUsage): ModelUsage {
  return {
    model: first.model,
    inputTokens: sumOrNull([first.inputTokens, second.inputTokens]),
    outputTokens: sumOrNull([first.outputTokens, second.outputTokens]),
    cacheReadTokens: sumOrNull([first.cacheReadTokens, second.cacheReadTokens]),
    cacheWriteTokens: sumOrNull([first.cacheWriteTokens, second.cacheWriteTokens]),
    costUsd: sumOrNull([first.costUsd, second.costUsd]),
  };
}
