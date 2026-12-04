const pad = (value: number) => String(value).padStart(2, '0');

/** Local wall-clock value for <input type="datetime-local">, e.g. "2026-11-26T14:30". */
export function toLocalInputValue(date: Date, mode: 'datetime' | 'date' = 'datetime'): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return mode === 'date' ? day : `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Parses "YYYY-MM-DD", "YYYY-MM-DDTHH:mm" or "YYYY-MM-DD HH:mm" as local time. */
export function fromLocalInputValue(value: string): Date | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?$/);
  if (!match) return null;
  const [, year, month, day, hours = '0', minutes = '0'] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));
  if (Number.isNaN(date.getTime()) || date.getMonth() !== Number(month) - 1) return null;
  return date;
}

/** "Good morning", "Good afternoon" or "Good evening", for the dashboards. */
export function dayGreeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  return hour < 18 ? 'Good afternoon' : 'Good evening';
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function sameDay(left: Date, right: Date): boolean {
  return left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate();
}
