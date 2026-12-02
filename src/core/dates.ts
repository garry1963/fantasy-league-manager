// Calendar-date helpers working on plain 'YYYY-MM-DD' strings in UTC, so results
// never depend on the machine's time zone or daylight-saving changes.

const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

function toDayNumber(value: string): number {
  if (!isValidIsoDate(value)) throw new Error(`Invalid date "${value}" (expected YYYY-MM-DD)`);
  const m = ISO_DATE.exec(value)!;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY;
}

function fromDayNumber(n: number): string {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(value: string, days: number): string {
  return fromDayNumber(toDayNumber(value) + days);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(value: string): number {
  return new Date(toDayNumber(value) * MS_PER_DAY).getUTCDay();
}

/** First date on or after `value` that falls on `weekday`. */
export function nextOnOrAfter(value: string, weekday: number): string {
  const offset = (weekday - dayOfWeek(value) + 7) % 7;
  return addDays(value, offset);
}

export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
