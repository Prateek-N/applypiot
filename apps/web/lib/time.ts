import { fromZonedTime, toZonedTime } from "date-fns-tz";

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Is `now` inside the [start, end) window in the given time zone? Handles windows that cross midnight. */
export function inWindow(now: Date, start: string, end: string, timezone: string): boolean {
  const local = toZonedTime(now, timezone);
  const cur = local.getHours() * 60 + local.getMinutes();
  const s = minutes(start);
  const e = minutes(end);
  if (s === e) return false;
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

/** Start of the local day (midnight) in the given time zone, as a UTC Date. */
export function startOfLocalDay(now: Date, timezone: string): Date {
  const local = toZonedTime(now, timezone);
  local.setHours(0, 0, 0, 0);
  return fromZonedTime(local, timezone);
}

/** Random gap between overnight submissions (section 2: 2–6 minutes). */
export function randomGapMs(minMin: number, maxMin: number, rand = Math.random): number {
  return Math.round((minMin + rand() * (maxMin - minMin)) * 60_000);
}
