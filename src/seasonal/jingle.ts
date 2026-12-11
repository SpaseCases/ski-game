import type { AudioEngine } from '../audio/engine.ts';
import { burst, lowpass, noiseBuffer, rng, tone } from '../audio/synth.ts';

// Sleigh bells (seasonal, see christmas.ts): a seeded recipe built from
// synth.ts's parts like the other sounds, rendered once in an
// OfflineAudioContext on the first map load of the season (never after
// January 5, and never by synth.ts, so no other sound changes). Five shakes
// of a strap of little bells, the last one let ring.

/** Its own seed, so no other recipe changes. */
const SEED = 1225;
const SECONDS = 1.6;
const RATE = 32000;
/** How loud it plays, against the game's other sounds (the new-best chime is about this loud). */
const GAIN = 0.32;

let buffer: AudioBuffer | null = null;
let making: Promise<void> | null = null;

/** Renders the bells (once); safe to call every map load. */
export function prepareJingle(): void {
  if (typeof OfflineAudioContext === 'undefined') return;
  making ??= render().then(
    (b) => {
      buffer = b;
    },
    (err: unknown) => console.warn('The sleigh bells could not be made:', err),
  );
}

/** Plays the bells on the game's bus (silent while a menu is open), `delay` s from now. */
export function playJingle(engine: AudioEngine, delay = 0): void {
  const ctx = engine.ctx;
  if (!ctx || ctx.state !== 'running' || !buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.value = GAIN;
  src.connect(g).connect(engine.game);
  src.start(ctx.currentTime + delay);
}

async function render(): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(SECONDS * RATE), RATE);
  const r = rng(SEED);
  const white = noiseBuffer(ctx, 'white', 1, SEED + 11);
  const bus = lowpass(ctx, ctx.destination, 9000);
  // Shake times and how hard: a quick double, a pause, a double, then one let ring.
  const shakes: readonly [number, number][] = [
    [0, 0.8],
    [0.13, 0.6],
    [0.36, 0.85],
    [0.49, 0.6],
    [0.74, 1],
  ];
  shakes.forEach(([at, strength], s) => {
    const ring = s === shakes.length - 1 ? 2.2 : 1;
    // The jingle of the strap: a little hiss of the pellets against the shells.
    burst(ctx, bus, r, { noise: white, t: at, decay: 0.03, gain: 0.25 * strength, type: 'highpass', freq: 6000, q: 0.7 });
    // Each bell struck a few times within the shake, at its own pitch, with metal's uneven partials.
    for (let b = 0; b < 7; b++) {
      const f = 2300 + 1500 * r();
      const t = at + 0.045 * r();
      const g = (0.12 + 0.1 * r()) * strength;
      const decay = (0.04 + 0.05 * r()) * ring;
      tone(ctx, bus, { t, f0: f, attack: 0.001, decay, gain: g });
      tone(ctx, bus, { t, f0: f * 2.76, attack: 0.001, decay: decay * 0.6, gain: g * 0.45 });
      tone(ctx, bus, { t, f0: f * 5.4, attack: 0.001, decay: decay * 0.35, gain: g * 0.2 });
    }
  });
  const out = await ctx.startRendering();
  const d = out.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]!));
  const k = peak > 0 ? 0.8 / peak : 1;
  // Normalized to 0.8, faded out over the last 80 ms.
  const fade = Math.round(0.08 * RATE);
  for (let i = 0; i < d.length; i++) d[i] = d[i]! * k * Math.min(1, (d.length - i) / fade);
  return out;
}
