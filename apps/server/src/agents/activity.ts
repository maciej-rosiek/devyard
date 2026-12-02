import { jsonOfLine, logTail } from './log-file.ts';
import type { LogFormat } from './log-report.ts';

const MAX_ACTIVITY_LINES = 40;
const MAX_LINE_LENGTH = 240;

export function activityOfLog(logFile: string, describe: LogFormat['describe']): string[] {
  return logTail(logFile)
    .split('\n')
    .flatMap((line) => describeLine(line, describe))
    .map((line) => (line.length > MAX_LINE_LENGTH ? `${line.slice(0, MAX_LINE_LENGTH)}...` : line))
    .slice(-MAX_ACTIVITY_LINES)
    .reverse();
}

function describeLine(line: string, describe: LogFormat['describe']): string[] {
  const trimmed = line.trim();
  if (trimmed === '') {
    return [];
  }
  const event = jsonOfLine(trimmed);
  if (event) {
    return describe(event);
  }
  return trimmed.startsWith('{') ? [] : [trimmed];
}
