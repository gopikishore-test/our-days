import { diffDays, eventsInYear, MONTHS, parseKey, startOfToday } from '../dates';
import { Settings, SpecialDay } from '../types';

export type PhotoItem = { ev: SpecialDay; uri: string };

/**
 * Photos from days that happened in a period. `prefix` is a date prefix: "2026-" for a year, "2026-03" for a month.
 * (A photo belongs to the date of the day it is attached to.)
 */
export function photosForPeriod(events: SpecialDay[], prefix: string): PhotoItem[] {
  const out: PhotoItem[] = [];
  [...events]
    .filter((e) => !e.deleted && e.date.startsWith(prefix))
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((ev) => ev.photos.forEach((p) => p.uri && out.push({ ev, uri: p.uri })));
  return out;
}

export type RecapPhoto = {
  uri: string;
  eventId: string;
  title: string; // "Anniversary dinner 🍷"
  date: string; // "12 Dec"
  by?: string; // who added the day
};

export type RecapInput = {
  kind: 'month' | 'year';
  heading: string; // "Our December" | "Us, 2026"
  periodLabel: string; // "December 2026" | "2026"
  filename: string;
  photos: RecapPhoto[]; // every photo in the period, oldest first
  stats: { days: number; photos: number; monthsWithPhotos: number; together?: number };
  names: string; // "Gopi & Priya" or ''
  accent: string;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Everything a recap needs, taken from this device's data and settings. */
export function buildRecap(kind: 'month' | 'year', events: SpecialDay[], settings: Settings, y: number, m: number): RecapInput {
  const f = settings.features;
  const prefix = kind === 'month' ? `${y}-${pad(m + 1)}` : `${y}-`;
  const items = photosForPeriod(events, prefix);

  const photos: RecapPhoto[] = items.map(({ ev, uri }) => {
    const d = parseKey(ev.date);
    return {
      uri,
      eventId: ev.id,
      title: `${ev.title} ${ev.emoji}`.trim(),
      date: `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`,
      by: ev.createdBy || undefined,
    };
  });

  let days = eventsInYear(events, y, f.repeatYearly);
  if (kind === 'month') days = days.filter((x) => x.date.getMonth() === m);

  const together =
    f.daysTogether && settings.togetherSince ? diffDays(parseKey(settings.togetherSince), startOfToday()) : undefined;
  const you = settings.yourName.trim(), them = settings.partnerName.trim();

  return {
    kind,
    heading: kind === 'month' ? `Our ${MONTHS[m]}` : `Us, ${y}`,
    periodLabel: kind === 'month' ? `${MONTHS[m]} ${y}` : String(y),
    filename: kind === 'month' ? `our-days-${y}-${pad(m + 1)}.png` : `our-days-${y}.png`,
    photos,
    stats: {
      days: days.length,
      photos: photos.length,
      monthsWithPhotos: new Set(items.map((i) => i.ev.date.slice(0, 7))).size,
      together: together !== undefined && together >= 0 ? together : undefined,
    },
    names: you && them ? `${you} & ${them}` : '',
    accent: settings.accent,
  };
}
