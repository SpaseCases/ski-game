import { CONFIG } from '../config.ts';
import type { AudioEngine } from '../audio/engine.ts';
import { burst, noiseBuffer, rng, tone } from '../audio/synth.ts';

// Snowballs' sounds (milestone 34): two seeded recipes like synth.ts's,
// rendered once in an OfflineAudioContext when the first lobby is joined
// (nobody riding alone renders or holds them): the throw, a short whoosh
// past the ear; and the hit, a soft thump of packed snow bursting. Each
// plays on the game's bus, quieter the further away it happens.

const SEED = 3401;
const RATE = 32000;

export type BallSound = 'throw' | 'hit';

const buffers = new Map<BallSound, AudioBuffer>();
let making: Promise<void> | null = null;

/** Renders both sounds (once); safe to call on every join. */
export function prepareBallSounds(): void {
  if (typeof OfflineAudioContext === 'undefined') return;
  making ??= Promise.all([render('throw', 0.35), render('hit', 0.5)]).then(
    () => undefined,
    (err: unknown) => console.warn('The snowball sounds could not be made:', err),
  );
}

/** Plays `id` heard from `distance` m (silent past CONFIG.mp.snowball.hearFar). */
export function playBall(engine: AudioEngine | null, id: BallSound, distance: number): void {
  const S = CONFIG.mp.snowball;
  const ctx = engine?.ctx;
  const buffer = buffers.get(id);
  if (!engine || !ctx || ctx.state !== 'running' || !buffer || distance > S.hearFar) return;
  const near = 1 - distance / S.hearFar;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = engine.pitch * (0.94 + Math.random() * 0.12);
  const g = ctx.createGain();
  g.gain.value = (id === 'throw' ? S.throwGain : S.hitGain) * near * near;
  src.connect(g).connect(engine.game);
  src.start();
}

async function render(id: BallSound, seconds: number): Promise<void> {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const seed = SEED + (id === 'throw' ? 0 : 50);
  const r = rng(seed);
  const pink = noiseBuffer(ctx, 'pink', 1, seed + 11);
  const brown = noiseBuffer(ctx, 'brown', 1, seed + 13);
  if (id === 'throw') {
    // A swish: noise swept up through a band, then falling away.
    burst(ctx, ctx.destination, r, { noise: pink, attack: 0.04, decay: 0.05, gain: 0.8, type: 'bandpass', freq: 700, freq1: 2400, q: 1.4 });
    burst(ctx, ctx.destination, r, { noise: pink, t: 0.03, attack: 0.02, decay: 0.04, gain: 0.35, type: 'highpass', freq: 3000, q: 0.6 });
  } else {
    // The thump: a low, dull burst and a quick falling note, then the crumbs.
    burst(ctx, ctx.destination, r, { noise: brown, decay: 0.05, gain: 1, type: 'lowpass', freq: 900, freq1: 250, q: 0.8 });
    tone(ctx, ctx.destination, { f0: 160, f1: 60, glide: 0.08, decay: 0.035, gain: 0.7 });
    burst(ctx, ctx.destination, r, { noise: pink, t: 0.02, decay: 0.06, gain: 0.3, type: 'bandpass', freq: 2200, q: 0.9 });
  }
  const out = await ctx.startRendering();
  const d = out.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]!));
  const k = peak > 0 ? 0.9 / peak : 1;
  const fade = Math.round(0.03 * RATE);
  for (let i = 0; i < d.length; i++) d[i] = d[i]! * k * Math.min(1, (d.length - i) / fade);
  buffers.set(id, out);
}
