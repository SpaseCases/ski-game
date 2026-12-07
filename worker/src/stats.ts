import { DurableObject } from 'cloudflare:workers';
import { LIVE_WINDOW_S, utcDay, type StatsAnswer } from '../../src/online/statsRules.ts';

// The visitor and live-player tracker (milestone 38): one Durable Object for
// the live set (`stats-live`) and one for play-tests (`stats-test`). A
// Durable Object rather than Firestore: a check-in every 2 minutes from
// every open game would be thousands of Firestore writes a day against
// Spark's 20,000 (shared with the boards and the marketplace), while here it
// is one request and one storage row, and the count of ids heard lately is
// a loop over a small map in memory.
//
// Storage (SQLite-backed, the only kind on Workers Free): `p:<tab id>` the
// last check-in time, so a count survives the object being evicted between
// check-ins; `d:<YYYY-MM-DD>` that UTC day's visits; `all` every visit.
// Old `p:` rows are deleted as they go stale; day rows are 20 bytes each and
// kept. Nothing personal: the ids are made per tab and never stored by the game.

/** How often stale ids are cleared (ms). */
const CLEAN_MS = 60_000;

export class Stats extends DurableObject {
  private readonly seen = new Map<string, number>();
  private loaded = false;
  private lastClean = 0;
  private day = '';
  private today = 0;
  private all = 0;

  /** One check-in: `id` heard now, a visit counted if `visit`; answers the counts. */
  async checkIn(id: string, visit: boolean): Promise<StatsAnswer> {
    const store = this.ctx.storage;
    const now = Date.now();
    if (!this.loaded) {
      for (const [key, at] of await store.list<number>({ prefix: 'p:' })) this.seen.set(key.slice(2), at);
      this.all = (await store.get<number>('all')) ?? 0;
      this.loaded = true;
    }
    const day = utcDay(now);
    if (day !== this.day) {
      this.day = day;
      this.today = (await store.get<number>(`d:${day}`)) ?? 0;
    }
    this.seen.set(id, now);
    const writes: Record<string, number> = { [`p:${id}`]: now };
    if (visit) {
      this.today++;
      this.all++;
      writes[`d:${day}`] = this.today;
      writes.all = this.all;
    }
    await store.put(writes);
    const cutoff = now - LIVE_WINDOW_S * 1000;
    if (now - this.lastClean > CLEAN_MS) {
      this.lastClean = now;
      const stale: string[] = [];
      for (const [key, at] of this.seen) {
        if (at < cutoff) {
          this.seen.delete(key);
          stale.push(`p:${key}`);
        }
      }
      // storage.delete takes up to 128 keys at once.
      for (let i = 0; i < stale.length; i += 128) await store.delete(stale.slice(i, i + 128));
    }
    let live = 0;
    for (const at of this.seen.values()) if (at >= cutoff) live++;
    return { now: live, today: this.today, all: this.all };
  }
}
