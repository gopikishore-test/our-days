import { SpecialDay } from './types';

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const pad = (n: number) => String(n).padStart(2, '0');

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const startOfToday = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
};

export const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

export const diffDays = (a: Date, b: Date) =>
  Math.round((b.getTime() - a.getTime()) / 86400000);

/** Next date (>= today) this event happens on, or null if it's a one-off in the past. */
export function nextOccurrence(ev: SpecialDay, yearlyEnabled: boolean, today = startOfToday()): Date | null {
  const base = parseKey(ev.date);
  if (!(ev.repeatYearly && yearlyEnabled)) return base >= today ? base : null;
  for (let y = today.getFullYear(); y <= today.getFullYear() + 1; y++) {
    // Feb 29 falls back to Feb 28 in non-leap years
    const day = base.getMonth() === 1 && base.getDate() === 29 ? Math.min(29, daysInMonth(y, 1)) : base.getDate();
    const c = new Date(y, base.getMonth(), day);
    if (c >= today) return c;
  }
  return null;
}

/** Does the event fall on this calendar day (honouring yearly repeat)? */
export function occursOn(ev: SpecialDay, day: Date, yearlyEnabled: boolean) {
  const b = parseKey(ev.date);
  if (ev.repeatYearly && yearlyEnabled) {
    return b.getMonth() === day.getMonth() && b.getDate() === day.getDate() && day.getFullYear() >= b.getFullYear();
  }
  return toKey(b) === toKey(day);
}

export const formatLong = (d: Date) =>
  `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

/** "3 years" style milestone for yearly events. */
export const yearsSince = (ev: SpecialDay, on: Date) => on.getFullYear() - parseKey(ev.date).getFullYear();

/** Every occurrence that lands in `year` (yearly events once per year, others only in their own year). */
export function eventsInYear(events: SpecialDay[], year: number, yearlyEnabled: boolean) {
  const out: { ev: SpecialDay; date: Date }[] = [];
  for (const ev of events) {
    const b = parseKey(ev.date);
    if (ev.repeatYearly && yearlyEnabled) {
      if (year >= b.getFullYear()) {
        const day = b.getMonth() === 1 && b.getDate() === 29 ? Math.min(29, daysInMonth(year, 1)) : b.getDate();
        out.push({ ev, date: new Date(year, b.getMonth(), day) });
      }
    } else if (b.getFullYear() === year) {
      out.push({ ev, date: b });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}
