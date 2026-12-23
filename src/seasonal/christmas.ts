import './christmas.css';

// Christmas 2026 (the user's request, 2026-12-11): a seasonal look that
// switches itself off at the start of January 5, 2027 in the player's own
// time, with no deploy. Everything seasonal lives in src/seasonal/ and is
// reached only through isChristmasActive(), so turning it off early is one
// constant (CHRISTMAS.enabled) and removing it is one revert. See
// docs/seasonal.md.
//
// What it adds while on (none of it touches the sim, scoring or saves):
// - bulbs and a star on every pine, baked into the pine model (christmasTrees.ts),
// - a holiday Locker set given free Dec 16-25 and kept after (gift.ts),
// - light flurries in clear, overcast and night weather (seasonSnowfall),
// - the title's painting decorated, falling snow over it, a greeting, and a
//   string of lights along the top of every menu sign (christmasTitle.ts,
//   christmas.css),
// - sleigh bells on arriving at a map and on a new best combo (jingle.ts).

export const CHRISTMAS = {
  /** The master switch: false turns every seasonal touch off, whatever the date or URL says. */
  enabled: true,
  /** Off from this moment on, in the player's local time (January 5, 2027, 00:00; months count from 0). */
  ends: new Date(2027, 0, 5, 0, 0, 0),
  /** Flurries (share of full snowfall) in weather that has none of its own. */
  flurries: 0.12,
};

let active: boolean | null = null;

/**
 * Whether the Christmas look is on. `?xmas=on` or `?xmas=off` in the
 * address forces it either way for testing (on still needs `enabled`).
 * Worked out once per visit, so a session that crosses midnight on
 * January 4 keeps its look until the next reload.
 */
export function isChristmasActive(): boolean {
  if (active !== null) return active;
  let forced: boolean | null = null;
  try {
    const v = new URLSearchParams(window.location.search).get('xmas');
    if (v === 'on' || v === '1') forced = true;
    else if (v === 'off' || v === '0') forced = false;
  } catch {
    forced = null;
  }
  active = CHRISTMAS.enabled && (forced ?? Date.now() < CHRISTMAS.ends.getTime());
  return active;
}

/** Marks the page (the seasonal CSS hangs off `html.xmas`). Call once at startup. */
export function startChristmas(): void {
  if (!isChristmasActive()) return;
  document.documentElement.classList.add('xmas');
}

/**
 * The snowfall to draw for a weather's own: the season's light flurries where
 * the weather has less. CONFIG is never written (milestone 44: that marked
 * every score as cheated).
 */
export function seasonSnowfall(own: number): number {
  return isChristmasActive() ? Math.max(own, CHRISTMAS.flurries) : own;
}

let greeted = false;

/** The greeting shown once per visit, on arriving at the first map; null after that (or when off). */
export function christmasGreeting(): string | null {
  if (!isChristmasActive() || greeted) return null;
  greeted = true;
  return 'Happy holidays! The mountain is decorated until January 5';
}
