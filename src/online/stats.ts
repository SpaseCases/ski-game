import { apiGet } from './api.ts';
import { CHECKIN_EVERY_S, utcDay, type StatsAnswer } from './statsRules.ts';

// The visitor and live-player tracker's game side (milestone 38): a tiny
// lazy chunk main imports once the game has started (after the first input).
// It checks in with the Worker now and every CHECKIN_EVERY_S while the tab is
// visible, with an id made for this tab (never stored), and marks the first
// check-in of a UTC day from this browser as a visit (main remembers the day
// in localStorage; with storage blocked every page load counts). Each answer
// becomes the title's line; a failure hides it.

export interface TrackerHooks {
  /** The UTC day this browser last counted a visit, or null (none, or storage blocked). */
  visitDay(): string | null;
  /** Remembers the day a visit counted. */
  setVisitDay(day: string): void;
  /** The title's line, or null to hide it. */
  show(text: string | null): void;
}

export function startTracker(h: TrackerHooks): void {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  let last = -Infinity;
  let busy = false;

  async function checkIn(): Promise<void> {
    if (busy || document.visibilityState !== 'visible') return;
    busy = true;
    last = performance.now();
    const day = utcDay(Date.now());
    const visit = h.visitDay() !== day;
    try {
      const a = await apiGet<StatsAnswer>('/v1/stats', visit ? { id, visit: '1' } : { id });
      if (visit) h.setVisitDay(day);
      h.show(statsText(a));
    } catch {
      h.show(null);
    } finally {
      busy = false;
    }
  }

  void checkIn();
  window.setInterval(() => void checkIn(), CHECKIN_EVERY_S * 1000);
  document.addEventListener('visibilitychange', () => {
    if (performance.now() - last >= CHECKIN_EVERY_S * 1000) void checkIn();
  });
}

/** "12 riding now · 48 today · 3,120 all time" */
export function statsText(a: StatsAnswer): string {
  const n = (x: number): string => Math.max(0, Math.floor(x)).toLocaleString('en-US');
  return `${n(a.now)} riding now · ${n(a.today)} today · ${n(a.all)} all time`;
}
