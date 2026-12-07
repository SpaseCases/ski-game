// The visitor and live-player tracker's rules (milestone 38), shared by the
// game (online/stats.ts) and the Worker (worker/src/stats.ts), which bundles
// it: no imports, no DOM.
//
// Each open game checks in every CHECKIN_EVERY_S while its tab is visible,
// with a random id made for that tab (never stored); the Worker counts the
// ids heard in the last LIVE_WINDOW_S as "riding now". A check-in marked as a
// visit (the first from this browser on a UTC day; the game remembers the
// day) adds one to today's and the all-time count. Nothing personal is sent.

/** How often an open, visible game checks in (s). */
export const CHECKIN_EVERY_S = 120;
/** An id heard within this long counts as riding now (s): two check-ins and some slack. */
export const LIVE_WINDOW_S = 300;
/** A tab's id: 10 lower-case letters and digits. */
export const TAB_ID_FORMAT = /^[a-z0-9]{10}$/;

/** What a check-in answers: riding now, visitors today (UTC) and all-time visits. */
export interface StatsAnswer {
  now: number;
  today: number;
  all: number;
}

/** The UTC day of a time, as YYYY-MM-DD (what "today" means on both sides). */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
