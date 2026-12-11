import { CONFIG } from '../config.ts';
import { TUNING } from '../sim/tuning.ts';

/**
 * The last frame's own work in ms (`sim`: its steps; `work`: steps, render
 * and the poll), measured only while `on` (the detailed frame-time readout,
 * ui/fps.ts). Time the GPU spends, or the browser between frames, isn't in it.
 */
export const loopTiming = { on: false, sim: 0, work: 0 };

/** Advances the simulation by exactly `dt` seconds. */
export type StepFn = (dt: number) => void;

/**
 * Draws a frame. `alpha` (0..1) is how far real time has moved past the last
 * simulation step, for interpolating between the previous and current state.
 */
export type RenderFn = (alpha: number, frameTime: number) => void;

/**
 * Fixed-timestep loop: the simulation runs at CONFIG.sim.stepHz no matter the
 * display rate, and rendering happens once per animation frame. Real time
 * is scaled by TUNING.sim.timeScale on its way into the accumulator (Slow
 * motion), so the sim still steps at stepHz, just fewer times. While
 * `paused()` is true no step runs and no time builds up: the accumulator
 * holds still, so the drawn frame (and its interpolation) stays put.
 * `poll` (milestone 26: the controllers) runs first in every frame, paused or
 * not, before any step, so a button pressed between frames reaches the
 * next step just as a key does.
 */
export function startLoop(step: StepFn, render: RenderFn, paused: () => boolean, poll?: (frameTime: number) => void): void {
  const dt = 1 / CONFIG.sim.stepHz;
  let accumulator = 0;
  let last = -1;

  const frame = (now: number): void => {
    requestAnimationFrame(frame);

    if (last < 0) last = now;
    let frameTime = (now - last) / 1000;
    last = now;
    if (frameTime > CONFIG.sim.maxFrameTime) frameTime = CONFIG.sim.maxFrameTime;
    poll?.(frameTime);

    if (!paused()) accumulator += frameTime * TUNING.sim.timeScale;
    const timed = loopTiming.on;
    const t1 = timed ? performance.now() : 0;
    while (accumulator >= dt) {
      step(dt);
      accumulator -= dt;
    }
    const t2 = timed ? performance.now() : 0;

    render(accumulator / dt, frameTime);
    if (timed) {
      loopTiming.sim = t2 - t1;
      loopTiming.work = performance.now() - now;
    }
  };

  requestAnimationFrame(frame);
}
