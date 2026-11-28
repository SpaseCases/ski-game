import { CONFIG } from '../config.ts';
import { sameLevel } from '../core/settings.ts';

/**
 * Auto quality (milestone 29: it climbs). The ladder is
 * CONFIG.quality.auto.rungs, from Low (rung 0) up to High without smooth
 * edges. It starts on the rung given (Low on a first visit, else where the
 * last visit settled) and watches real frame times while riding, a window
 * at a time (`window` s of riding; a frame misses when it takes longer than
 * `budgetMs`):
 * - `upWindows` windows in a row with at most `upShare` of the frames
 *   missing: it steps up a rung. The browser holds frames to the screen's
 *   refresh, so spare time can't be seen in them: a step up is a try.
 * - The first window after a step up (or the visit's first, when it started
 *   above Low) misses more than `probeShare`: it steps back down.
 * - Any window with `missShare` or more missing: it steps down.
 * A step down also sets the highest rung it may try again this visit to the
 * one it fell to, so it never swings up and down. Nothing is judged while
 * the game waits (menus, the trail map, loading), and for `settle` s after
 * a step, a map load, a respawn or any wait, so a jump's one long frame
 * never counts. Rungs that draw the same as the one below them on this
 * screen (a pixel ratio the screen doesn't have) are skipped.
 */
export class AutoQuality {
  /** Rungs that draw something different on this screen, bottom up (indexes into CONFIG.quality.auto.rungs). */
  private readonly ladder: number[] = [];
  /** Where on `ladder` it is, and the highest place it may still try this visit. */
  private at: number;
  private top: number;
  /** The last change was a step up (or the start above Low) not judged yet. */
  private probing: boolean;
  /** Windows in a row clean enough to step up. */
  private clean = 0;
  private elapsed = 0;
  private frames = 0;
  private misses = 0;
  private settling: number;

  constructor(rung: number) {
    const rungs = CONFIG.quality.auto.rungs;
    for (let r = 0; r < rungs.length; r++) {
      const below = this.ladder[this.ladder.length - 1];
      if (below === undefined || !sameLevel(rungs[r]!, rungs[below]!)) this.ladder.push(r);
    }
    // The highest place at or under the rung given.
    this.at = 0;
    for (let i = 0; i < this.ladder.length; i++) if (this.ladder[i]! <= rung) this.at = i;
    this.top = this.ladder.length - 1;
    this.probing = this.at > 0;
    this.settling = CONFIG.quality.auto.settle;
  }

  /** The rung in use (an index into CONFIG.quality.auto.rungs; 0 = Low). */
  get rung(): number {
    return this.ladder[this.at]!;
  }

  /** Something just changed what a frame costs (a map, a respawn, a menu): don't judge for a while. */
  hold(): void {
    this.settling = CONFIG.quality.auto.settle;
    this.elapsed = 0;
    this.frames = 0;
    this.misses = 0;
  }

  /**
   * One drawn frame, `frameTime` real seconds after the one before.
   * `riding`: the game is running (not waiting). Returns 'up' or 'down' when
   * this frame ended a window and moved a rung (the caller applies it),
   * 'kept' when it ended a window and the rung holds, else null.
   */
  frame(frameTime: number, riding: boolean): 'up' | 'down' | 'kept' | null {
    const a = CONFIG.quality.auto;
    // A frame as long as the loop's cap is a stall (a hidden tab, a load), not the frame rate.
    if (!riding || frameTime >= CONFIG.sim.maxFrameTime) {
      if (!riding) this.hold();
      return null;
    }
    if (this.settling > 0) {
      this.settling -= frameTime;
      return null;
    }
    this.elapsed += frameTime;
    this.frames++;
    if (frameTime * 1000 > a.budgetMs) this.misses++;
    if (this.elapsed < a.window) return null;
    const share = this.misses / this.frames;
    this.elapsed = 0;
    this.frames = 0;
    this.misses = 0;
    const tried = this.probing;
    this.probing = false;
    if (this.at > 0 && (share >= a.missShare || (tried && share > a.probeShare))) {
      this.at--;
      this.top = this.at;
      this.clean = 0;
      this.settling = a.settle;
      return 'down';
    }
    this.clean = share <= a.upShare ? this.clean + 1 : 0;
    if (this.clean >= a.upWindows && this.at < this.top) {
      this.at++;
      this.probing = true;
      this.clean = 0;
      this.settling = a.settle;
      return 'up';
    }
    return 'kept';
  }
}
