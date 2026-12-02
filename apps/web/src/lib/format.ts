import type { UsageTotals } from '@devyard/server/api/contract.ts';

export type TokenCounts = Pick<UsageTotals, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatCost(usd: number): string {
  if (usd === 0) return '$0';
  if (usd < 0.01) return '<$0.01';
  if (usd >= 1000) return `$${Math.round(usd).toLocaleString('en-US')}`;
  return `$${usd.toFixed(2)}`;
}

export function formatTokens(count: number): string {
  if (count >= 1_000_000_000) return `${trimZero((count / 1_000_000_000).toFixed(1))}B`;
  if (count >= 1_000_000) return `${trimZero((count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1))}M`;
  if (count >= 1_000) return `${trimZero((count / 1_000).toFixed(count >= 10_000 ? 0 : 1))}k`;
  return String(count);
}

export function totalTokens(counts: TokenCounts): number {
  return counts.inputTokens + counts.outputTokens + cacheTokens(counts);
}

export function cacheTokens(counts: TokenCounts): number {
  return counts.cacheReadTokens + counts.cacheWriteTokens;
}

export function formatDuration(ms: number): string {
  if (ms < MINUTE) return `${Math.max(0, Math.round(ms / SECOND))}s`;
  if (ms < HOUR) {
    const minutes = Math.floor(ms / MINUTE);
    const seconds = Math.floor((ms % MINUTE) / SECOND);
    return seconds > 0 && minutes < 10 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(ms / HOUR);
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

export function formatElapsed(fromIso: string, now: number): string {
  return formatDuration(now - Date.parse(fromIso));
}

export function formatAge(iso: string, now: number): string {
  const ms = now - Date.parse(iso);
  if (ms < MINUTE) return 'just now';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h ago`;
  if (ms < 30 * DAY) return `${Math.floor(ms / DAY)}d ago`;
  return formatDate(iso);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export interface Change {
  text: string;
  direction: 'up' | 'down' | 'flat';
}

export function formatChange(current: number, previous: number): Change {
  if (previous === 0) return current === 0 ? { text: '0%', direction: 'flat' } : { text: 'new', direction: 'up' };
  const percent = ((current - previous) / previous) * 100;
  if (Math.abs(percent) < 0.5) return { text: '0%', direction: 'flat' };
  return { text: `${percent > 0 ? '+' : ''}${Math.round(percent)}%`, direction: percent > 0 ? 'up' : 'down' };
}

export function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}

export function formatFields(fields: Record<string, unknown>): string {
  return Object.entries(fields)
    .map(([key, value]) => `${key}: ${formatValue(value)}`)
    .join(' · ');
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function trimZero(text: string): string {
  return text.endsWith('.0') ? text.slice(0, -2) : text;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
