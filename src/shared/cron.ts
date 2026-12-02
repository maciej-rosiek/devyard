const MINUTE_MS = 60_000;
const LONGEST_LOOKBACK_MS = 8 * 24 * 60 * MINUTE_MS;

interface Field {
  min: number;
  max: number;
}

const FIELDS: Field[] = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12 },
  { min: 0, max: 7 },
];

export interface Cron {
  minutes: Set<number>;
  hours: Set<number>;
  days: Set<number>;
  months: Set<number>;
  weekdays: Set<number>;
  anyDay: boolean;
  anyWeekday: boolean;
}

interface ZonedMinute {
  minute: number;
  hour: number;
  day: number;
  month: number;
  weekday: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function valuesOf(part: string, { min, max }: Field): number[] | undefined {
  const [range = '', stepText] = part.split('/');
  const step = stepText === undefined ? 1 : Number(stepText);
  if (!Number.isInteger(step) || step < 1) {
    return undefined;
  }
  const [startText = '', endText] = range === '*' ? [String(min), String(max)] : range.split('-');
  const start = Number(startText);
  const end = endText === undefined ? (stepText === undefined ? start : max) : Number(endText);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
    return undefined;
  }
  const values: number[] = [];
  for (let value = start; value <= end; value += step) {
    values.push(value);
  }
  return values;
}

function setOf(text: string, field: Field): Set<number> | undefined {
  const values = text.split(',').map((part) => valuesOf(part, field));
  return values.every((list) => list !== undefined) ? new Set(values.flatMap((list) => list ?? [])) : undefined;
}

export function parseCron(expression: string): Cron | undefined {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== FIELDS.length) {
    return undefined;
  }
  const sets = parts.map((part, index) => {
    const field = FIELDS[index];
    return field === undefined ? undefined : setOf(part, field);
  });
  const [minutes, hours, days, months, weekdays] = sets;
  if (!minutes || !hours || !days || !months || !weekdays) {
    return undefined;
  }
  if (weekdays.has(7)) {
    weekdays.add(0);
  }
  return { minutes, hours, days, months, weekdays, anyDay: parts[2] === '*', anyWeekday: parts[4] === '*' };
}

function zonedMinuteOf(at: Date, format: Intl.DateTimeFormat): ZonedMinute {
  const parts = Object.fromEntries(format.formatToParts(at).map((part) => [part.type, part.value]));
  return {
    minute: Number(parts['minute']),
    hour: Number(parts['hour']) % 24,
    day: Number(parts['day']),
    month: Number(parts['month']),
    weekday: WEEKDAYS.indexOf(parts['weekday'] ?? ''),
  };
}

function matches(cron: Cron, at: ZonedMinute): boolean {
  const dayMatches = cron.days.has(at.day);
  const weekdayMatches = cron.weekdays.has(at.weekday);
  const dayOk = cron.anyDay || cron.anyWeekday ? dayMatches && weekdayMatches : dayMatches || weekdayMatches;
  return cron.minutes.has(at.minute) && cron.hours.has(at.hour) && cron.months.has(at.month) && dayOk;
}

export function latestDueMinute(cron: Cron, timeZone: string, after: Date, upTo: Date): Date | undefined {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'short',
  });
  const earliest = Math.max(after.getTime() + 1, upTo.getTime() - LONGEST_LOOKBACK_MS);
  for (let minute = Math.floor(upTo.getTime() / MINUTE_MS) * MINUTE_MS; minute >= earliest; minute -= MINUTE_MS) {
    if (matches(cron, zonedMinuteOf(new Date(minute), format))) {
      return new Date(minute);
    }
  }
  return undefined;
}
