import { readStored, writeStored } from './storage.ts';

// Gifts: Locker items a player is given rather than having from the start,
// kept on this computer once given (gifts.v1, a JSON list of gift ids). The
// first is the 2026 holiday set (Case's ask, 2026-12-11): an ugly Christmas
// sweater, candy-cane skis and boards, and a holiday beanie, given free to
// anyone who plays from December 16 through Christmas Day 2026 and theirs
// to keep after that. Handing them out is the seasonal module's job
// (src/seasonal/gift.ts, which goes away after the season); this file and
// the items stay, so a player who got the set keeps it. The Locker shows a
// gift's items only to a player who owns it, to the developer, or while
// worn (another rider's look can still be drawn in them). Wiped storage
// loses the gift like any other save.

const KEY = 'gifts.v1';

/** The 2026 holiday set. */
export const HOLIDAY_GIFT = 'holiday-2026';

/** Every gift's items, by the ids the outfit uses for them. */
const ITEMS: Record<string, { patterns: readonly string[]; headwear: readonly string[]; graphics: readonly string[] }> = {
  [HOLIDAY_GIFT]: {
    patterns: ['sweater'],
    headwear: ['holiday'],
    graphics: ['park-candycane', 'big-candycane', 'carving-candycane', 'board-park-candycane', 'board-free-candycane', 'board-carve-candycane'],
  },
};

let owned: Set<string> | null = null;

function load(): Set<string> {
  if (owned) return owned;
  owned = new Set();
  try {
    const parsed: unknown = JSON.parse(readStored(KEY) ?? '[]');
    if (Array.isArray(parsed)) for (const id of parsed) if (typeof id === 'string' && id in ITEMS) owned.add(id);
  } catch {
    // Unreadable: no gifts.
  }
  return owned;
}

export function hasGift(id: string): boolean {
  return load().has(id);
}

/** Gives a gift and saves it: true when it's new to this computer. */
export function grantGift(id: string): boolean {
  const set = load();
  if (set.has(id) || !(id in ITEMS)) return false;
  set.add(id);
  writeStored(KEY, JSON.stringify([...set]));
  return true;
}

function giftOf(kind: 'patterns' | 'headwear' | 'graphics', id: string): string | null {
  for (const [gift, items] of Object.entries(ITEMS)) if (items[kind].includes(id)) return gift;
  return null;
}

/** True when this pattern, headwear or ski or board graphic is part of a gift this player hasn't been given (the Locker hides it). */
export function lockedPattern(id: string): boolean {
  const g = giftOf('patterns', id);
  return g !== null && !hasGift(g);
}
export function lockedHeadwear(id: string): boolean {
  const g = giftOf('headwear', id);
  return g !== null && !hasGift(g);
}
export function lockedGraphic(id: string): boolean {
  const g = giftOf('graphics', id);
  return g !== null && !hasGift(g);
}
/** True for any gift item, given or not (the Locker marks it as a gift). */
export function giftItem(id: string): boolean {
  return giftOf('patterns', id) !== null || giftOf('headwear', id) !== null || giftOf('graphics', id) !== null;
}
