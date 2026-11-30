import { CONFIG } from '../config.ts';
import type { RailShape } from '../maps/types.ts';
import { sketchyLanding } from '../sim/score.ts';
import type { SkierState } from '../sim/skier.ts';
import { RIDE } from '../sim/tuning.ts';
import { AudioEngine, Voice } from './engine.ts';
import type { NoiseId } from './synth.ts';

// The skier's sounds. Like the snow effects, they're worked out from the
// sim's state as it changes, and the sim knows nothing of them: each sim
// step is compared with the one before for events (a pop, a landing, a
// crash, a pole plant or a skating push, getting onto a rail), and each frame sets the
// continuous sounds (the carve's hiss, the brake's scrape, the wind, the
// rail under the skis) from the state as it is.

/** A continuous sound's target: its gain and its filter's frequency (Hz). */
export interface Target {
  gain: number;
  freq: number;
}

/** 0 at or under a, 1 at or over b, smooth between. */
export function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// The targets from the state, as plain functions (the dev WAV export plays them too).

/** What a continuous sound plays: its noise and the kind of filter that shapes it (the WAV export builds the same). */
export interface VoiceKind {
  noise: NoiseId;
  filter: BiquadFilterType;
}
/**
 * The carve (and a crash's slide, on the same voice): the snow noise under
 * a low-pass, so speed opens it up from a soft "shh" without the band-pass
 * peak round 2 kHz it used to have, which was shrill and the loudest thing heard.
 */
export const CARVE_VOICE: VoiceKind = { noise: 'snow', filter: 'lowpass' };
/** The wind: a low-pass with a little resonance, a "whoo" rather than a hiss. */
export const WIND_VOICE: VoiceKind = { noise: 'pink', filter: 'lowpass' };
/** The brake's scrape. */
export const BRAKE_VOICE: VoiceKind = { noise: 'scrape', filter: 'bandpass' };

/** The snow's hiss at `speed` m/s, leaning `lean` rad into the turn, in powder or not. */
export function carveTarget(speed: number, lean: number, powder: boolean, out: Target): Target {
  const c = CONFIG.audio.carve;
  const k = smooth(c.speedMin, c.speedFull, speed);
  const edge = smooth(c.edgeMin, c.edgeFull, Math.abs(lean));
  out.gain = c.gain * k * (c.edgeBase + (1 - c.edgeBase) * edge) * (powder ? c.powderGain : 1);
  out.freq = lerp(c.freqLow, c.freqHigh, k) * (1 + (c.edgeFreq - 1) * edge) * (powder ? c.powderFreq : 1);
  return out;
}

/** Tumbling along the snow in a crash at `speed`. */
export function slideTarget(speed: number, out: Target): Target {
  const c = CONFIG.audio.slide;
  out.gain = c.gain * smooth(0, c.speedFull, speed);
  out.freq = c.freq;
  return out;
}

/** Braking (`brake` 0..1) at `speed`. */
export function brakeTarget(speed: number, brake: number, out: Target): Target {
  const c = CONFIG.audio.brake;
  const k = smooth(c.speedMin, c.speedFull, speed);
  out.gain = c.gain * brake * k;
  out.freq = lerp(c.freqLow, c.freqHigh, k);
  return out;
}

/**
 * Rushing air at `speed`, on the snow or in the air, `t` seconds into the
 * sound's clock: it comes and goes in slow gusts, so it never sits still.
 */
export function windTarget(speed: number, air: boolean, t: number, out: Target): Target {
  const c = CONFIG.audio.wind;
  const k = smooth(c.speedMin, c.speedFull, speed);
  // Three slow waves that never line up (periods of about 1.6 to 10 s).
  const g = c.gust * (0.55 * Math.sin(t * 1.7) + 0.3 * Math.sin(t * 0.63 + 1.3) + 0.15 * Math.sin(t * 3.9 + 0.4));
  out.gain = k * (air ? c.air : c.ground) * (1 + g);
  out.freq = lerp(c.freqLow, c.freqHigh, k) * (air ? c.airFreq : 1) * (1 + c.gustFreq * g);
  return out;
}

/** Sliding a rail or box at `speed` along it, braking `brake`: metal or not. */
export function railTarget(speed: number, brake: number, metal: boolean, out: Target): Target {
  const c = CONFIG.audio.rail;
  const m = metal ? c.metal : c.other;
  const k = smooth(c.speedMin, c.speedFull, speed);
  out.gain = m.gain * k * (1 + c.brake * brake);
  out.freq = lerp(m.freqLow, m.freqHigh, k);
  return out;
}

/**
 * True for a rail that sounds like metal: a metal rail or handrail, or a
 * loop or corkscrew. Boxes (even with metal decks: `metal` is for how they
 * slide), logs, tubes and bonk jibs sound like the other jibs.
 */
export function ringsMetal(rail: RailShape): boolean {
  return rail.kind === 'rail' && (rail.look === 'metal' || rail.look === 'handrail' || rail.look === 'loop' || rail.look === 'corkscrew');
}

export class RidingSounds {
  private readonly engine: AudioEngine;
  private readonly carve: Voice;
  private readonly brake: Voice;
  private readonly wind: Voice;
  private metal: Voice | null = null;
  private wood: Voice | null = null;
  private readonly t: Target = { gain: 0, freq: 0 };
  /** Called with where a clean landing came down, or a crash happened (for the crowd and the lift riders). */
  onCleanLanding: (x: number, z: number) => void = () => {};
  onCrash: (x: number, z: number) => void = () => {};
  /** Whether the skier carries poles: a push plants them ('pole'), or else skates ('skate'). */
  poles = true;

  private readonly ctx: AudioContext;

  constructor(engine: AudioEngine, ctx: AudioContext) {
    this.engine = engine;
    this.ctx = ctx;
    const n = engine.noise;
    const out = engine.game;
    const a = CONFIG.audio;
    this.carve = new Voice(ctx, n.get(CARVE_VOICE.noise)!, out, CARVE_VOICE.filter, 1000, a.carve.q);
    this.brake = new Voice(ctx, n.get(BRAKE_VOICE.noise)!, out, BRAKE_VOICE.filter, 1000, a.brake.q);
    this.wind = new Voice(ctx, n.get(WIND_VOICE.noise)!, out, WIND_VOICE.filter, 500, a.wind.q);
    // The rails' voices wait for their loops to be made.
    engine.onLoop((id) => {
      const buf = engine.loops.get(id)!;
      if (id === 'metal') this.metal = new Voice(ctx, buf, out, 'lowpass', 4000, 0.7);
      if (id === 'wood') this.wood = new Voice(ctx, buf, out, 'lowpass', 1000, 0.7);
    });
  }

  /** One sim step from `prev` to `s`: plays what happened in it. */
  step(prev: SkierState, s: SkierState, rails: readonly RailShape[]): void {
    const e = this.engine;
    const a = CONFIG.audio;
    if (s.bailed) {
      if (!prev.bailed) {
        e.play('bail');
        this.onCrash(s.position.x, s.position.z);
      }
      return;
    }
    // Pop: the pop was spent and the skier was thrown up off the snow (not just rolling off an edge).
    if (prev.canPop && !s.canPop && s.velocity.y - prev.velocity.y > 1) {
      e.play('pop', a.pop.min + (1 - a.pop.min) * Math.max(prev.crouch, prev.butterAmount));
    }
    if (s.landTime < prev.landTime) {
      if (s.rail >= 0) {
        this.railOn(s, rails);
      } else {
        const L = a.landing;
        const impact = s.landImpact;
        if (impact >= L.hard) e.play('landHard', 0.6 + 0.4 * smooth(L.hard, L.full, impact));
        else if (impact >= L.min) e.play('landSoft', 0.3 + 0.7 * smooth(L.min, L.hard, impact));
        if (prev.airTime >= a.cheer.minAir && !sketchyLanding(s, prev.airTime, prev.railExit)) this.onCleanLanding(s.position.x, s.position.z);
      }
    } else if (prev.rail < 0 && s.rail >= 0) {
      this.railOn(s, rails);
    }
    // A push: poles planted, a skating step without them, or on a board the back foot (milestone 22).
    if (s.poleTime < prev.poleTime && s.grounded && s.rail < 0 && s.lift < 0) e.play(RIDE.board ? 'footPush' : this.poles ? 'pole' : 'skate');
  }

  /** Sets the continuous sounds from the skier's state `s` now (at game speed `pitch`, in powder or not). */
  update(s: SkierState, rails: readonly RailShape[], powder: boolean, pitch: number): void {
    const t = this.t;
    const speed = s.velocity.length();
    // On a chairlift's chair (milestone 17) the skis are off the snow: only the wind is heard.
    const sitting = s.lift >= 0 && s.liftChair >= 0;
    const onSnow = s.grounded && s.rail < 0 && !s.bailed && !sitting;
    const b = CONFIG.audio.board;
    if (onSnow) {
      carveTarget(speed, s.lean, powder, t);
      // A board carves on one long edge: a little louder and lower than two skis.
      if (RIDE.board) {
        t.gain *= b.carveGain;
        t.freq *= b.carveFreq;
      }
    } else if (s.bailed) slideTarget(speed, t);
    else t.gain = 0;
    this.carve.set(t.gain, t.freq, pitch);
    brakeTarget(speed, onSnow ? s.brake : 0, t);
    if (RIDE.board) {
      t.gain *= b.brakeGain;
      t.freq *= b.brakeFreq;
    }
    this.brake.set(t.gain, t.freq, pitch);
    windTarget(speed, (!s.grounded || sitting) && !s.bailed, this.ctx.currentTime, t);
    this.wind.set(t.gain, t.freq, pitch, 0, CONFIG.audio.wind.tau);
    const rail = s.rail >= 0 ? rails[s.rail] : undefined;
    const metal = rail !== undefined && ringsMetal(rail);
    if (rail) railTarget(Math.abs(s.railSpeed), s.brake, metal, t);
    else t.gain = 0;
    this.metal?.set(metal ? t.gain : 0, t.freq, pitch, 0, 0.03);
    this.wood?.set(rail && !metal ? t.gain : 0, t.freq, pitch, 0, 0.03);
  }

  /** The gains the continuous sounds are heading for (dev readout). */
  levels(): Record<string, number> {
    return { carve: this.carve.level, brake: this.brake.level, wind: this.wind.level, railMetal: this.metal?.level ?? 0, railOther: this.wood?.level ?? 0 };
  }

  private railOn(s: SkierState, rails: readonly RailShape[]): void {
    const rail = rails[s.rail];
    const c = CONFIG.audio.railOn;
    const k = c.min + (1 - c.min) * smooth(0, c.full, Math.abs(s.railSpeed));
    this.engine.play(rail && ringsMetal(rail) ? 'railMetal' : 'railWood', k);
  }
}
