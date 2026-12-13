import { grantGift, hasGift, HOLIDAY_GIFT } from '../core/gifts.ts';
import { CHRISTMAS } from './christmas.ts';

// The 2026 holiday gift's giveaway (Case's ask, 2026-12-11): the holiday set
// (core/gifts.ts: the sweater print, candy-cane skis and boards, the holiday
// beanie) is given free to anyone who plays from Wednesday, December 16
// through Christmas Day, in the player's own time, and kept after that.
// Only the giving lives here: removing src/seasonal/ after the season stops
// the giveaway, and every player who got the set keeps it (the items and
// gifts.v1 live in core). `?xmas-gift=on` opens the window for testing,
// `?xmas-gift=off` shuts it; CHRISTMAS.enabled false shuts it too.

export const HOLIDAY_GIFT_WINDOW = {
  /** Given from this moment (December 16, 2026, 00:00 local; months count from 0). */
  opens: new Date(2026, 11, 16, 0, 0, 0),
  /** Until this moment (December 26, 2026, 00:00 local: Christmas Day is the last day). */
  closes: new Date(2026, 11, 26, 0, 0, 0),
};

/** What this visit made of the gift: just given, already owned, not open yet, or over (or switched off). */
export type GiftStatus = 'given' | 'owned' | 'soon' | 'over';

let status: GiftStatus | null = null;

function forced(): boolean | null {
  try {
    const v = new URLSearchParams(window.location.search).get('xmas-gift');
    if (v === 'on' || v === '1') return true;
    if (v === 'off' || v === '0') return false;
  } catch {
    // No address to read: go by the date.
  }
  return null;
}

/** Gives the holiday set when the window is open (once per visit; call at startup, before the Locker is built). */
export function claimHolidayGift(): GiftStatus {
  if (status) return status;
  if (hasGift(HOLIDAY_GIFT)) return (status = 'owned');
  const now = Date.now();
  const force = forced();
  const open = CHRISTMAS.enabled && (force ?? (now >= HOLIDAY_GIFT_WINDOW.opens.getTime() && now < HOLIDAY_GIFT_WINDOW.closes.getTime()));
  if (open) {
    grantGift(HOLIDAY_GIFT);
    return (status = 'given');
  }
  return (status = force === false || !CHRISTMAS.enabled || now >= HOLIDAY_GIFT_WINDOW.closes.getTime() ? 'over' : 'soon');
}

let told = false;

/** The toast for a set just given, once per visit (null otherwise). */
export function giftNote(): string | null {
  if (told || status !== 'given') return null;
  told = true;
  return 'A holiday gift for you: a holiday sweater, candy-cane skis and a holiday beanie are in your Locker, yours to keep';
}

/** The title's line about the gift, under the greeting (null when there's nothing to say). */
export function giftLine(): string | null {
  if (status === 'soon') return 'A free holiday set comes to the Locker on December 16. Play any day through Christmas to keep it.';
  if (status === 'given') return 'Your holiday gift is in the Locker: a sweater, candy-cane skis and a beanie, yours to keep.';
  if (status === 'owned' && Date.now() < HOLIDAY_GIFT_WINDOW.closes.getTime()) return 'Your holiday set is in the Locker.';
  return null;
}
