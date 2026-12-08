import { Quaternion, Vector3 } from 'three';
import { CONFIG } from '../config.ts';
import { GRAB_ACTIONS } from '../core/input.ts';
import { shapeSurfaceAt, SURFACE } from '../maps/shapes.ts';
import type { BoxStyle, Heightfield, RailShape, RailStyle } from '../maps/types.ts';
import { clearsZone, crossesFence, type Gaps } from './gaps.ts';
import { wrapAngle, type SkierState } from './skier.ts';
import { railFrame } from './rails.ts';
import { anyCheat, configChanged, RIDE, TUNING } from './tuning.ts';

// Scoring: combos of tricks with a timer (GAME_DESIGN.md, Scoring). It reads
// the skier's state after each fixed step and works out what happened from
// the change since the step before (taking off, landing, catching a rail,
// crashing), so the physics never knows it's being scored.
//
// A trick (a landed spin, flip, Lincoln loop or grab, a rail slide, a
// butter pivot or press on the snow, or a gap: an open gap jump, a map's
// named gap, a rail transfer or a fence hop) adds
// points and multiplier and tops the combo timer up; a big air with no trick
// scores and tops it up but adds no multiplier. Carving hard at speed and
// small airs add a trickle of points and slow the drain, but never top it
// up. When the timer runs out on the snow the combo is banked: its points
// times its multiplier. A crash loses it. The timer runs on sim time, so slow
// motion slows it too and the pause menu stops it.
//
// Rotation is measured from the skier's trick quaternion, step by step in
// the body's own axes (x flips, y spins, z Lincoln loops), so it counts what
// the body really turned: a carve into the lip that carries spin counts, the
// skis following the flight path doesn't. Each axis keeps its rotation in
// runs each way (see Runs), so turning back counts as a reverse, and
// wiggling back and forth counts nothing.
//
// On a snowboard (milestone 22, sim/tuning.ts RIDE) the same tricks take a
// snowboarder's names: a spin is frontside or backside (the chest turning
// toward the way the rider goes first, which flips with the stance and with
// riding backwards), riding backwards is fakie, a Lincoln loop is a wildcat
// (over the heels) or a tamedog (over the toes), and a rail is a 50-50, a
// nose or tail press, or a boardslide or lipslide (see RailTrack).

export type ScoreEventKind = 'trick' | 'bank' | 'lost';
/** How a trick landed: 'airbag' (milestone 17) scores like 'sketchy' and says where it landed. */
export type Landing = 'clean' | 'sketchy' | 'airbag' | '';

/** Most grabs one trick names (the longest held). */
export const MAX_GRABS = 6;

export interface ScoreEvent {
  kind: ScoreEventKind;
  /** A trick: the move without its grabs ("Switch cork 720", "Rail slide", "Air"), or '' for grabs alone. */
  name: string;
  /** A trick: its grabs, indices into GRAB_ACTIONS, longest held first (grabCount of them). */
  grabs: Int16Array;
  grabCount: number;
  /** A rail or box: meters slid (0 for an air). */
  meters: number;
  /** A trick: points it added (after any repeat). */
  points: number;
  /** An air landed on the snow: clean or sketchy ('' onto a rail, or a slide). */
  landing: Landing;
  /** Landed riding switch. */
  switchOut: boolean;
  /** How many times this trick came before in the combo (0: new). */
  repeat: number;
  /** Multiplier the trick added. */
  gain: number;
  /** Banked or lost: the combo's score (its points times its multiplier). */
  total: number;
  /** Banked or lost: a cheat was on (or the tuning panel had changed a number) during the combo. */
  tainted: boolean;
}

/** Events kept for readers (the HUD): far more than one frame can make. */
const RING = 16;

/** Most runs one rotation keeps before the one going (more still count toward which axis led, but score nothing). */
const MAX_RUNS = 8;

/**
 * Rotation about one axis, split into runs each way: a run ends when the
 * rotation turns back more than CONFIG.score.reverseMin from its furthest
 * point, and the next run starts there, going the other way. Angles are
 * signed radians, as summed in AirTrack (or a butter's turn).
 */
export interface Runs {
  /** The run going: its direction (1, -1, or 0 before it has moved), where it started and its furthest point, and the whole rotation (all axes) at each. */
  dir: number;
  start: number;
  far: number;
  startTotal: number;
  farTotal: number;
  /** Runs already over (at most MAX_RUNS kept): each one's signed size and the whole rotation during it. */
  count: number;
  readonly size: Float64Array;
  readonly total: Float64Array;
  /** The sizes of every run over, unsigned, summed (kept or not). */
  path: number;
}

interface AirTrack {
  active: boolean;
  time: number;
  /** Rotation so far (radians, signed) about each body axis, and in all. */
  flip: number;
  spin: number;
  lincoln: number;
  total: number;
  /** The same rotations in runs each way. */
  readonly flipRuns: Runs;
  readonly spinRuns: Runs;
  readonly lincolnRuns: Runs;
  /** Seconds each grab was held. */
  grab: Float64Array;
  fromRail: boolean;
  /** The rail taken off from (-1: the snow), and where (x, z) the air started. */
  rail: number;
  x0: number;
  z0: number;
  switchTakeoff: boolean;
  /** Popped out of a butter: 1 off the tips (a nollie), -1 off the tails (an ollie), 0 not. */
  butter: number;
}

interface ButterTrack {
  active: boolean;
  /** 1 the tips, -1 the tails. */
  end: number;
  /** Seconds pressed, and the skis' turn on the snow while pressed (radians, signed), also in runs each way. */
  time: number;
  turn: number;
  readonly runs: Runs;
}

/** A wallride in progress: meters ridden on the wooden face, and points so far. */
interface WallTrack {
  active: boolean;
  meters: number;
  points: number;
}

interface RailTrack {
  active: boolean;
  rail: number;
  meters: number;
  sideMeters: number;
  switchMeters: number;
  points: number;
  /** Radians a 3D rail's up has turned under the skis so far (a loop or a corkscrew goes all the way round). */
  turn: number;
  /**
   * A board (milestone 22): the side of the rail the rider came onto it
   * from (-1 its left, 1 its right, 0 straight down its line, which counts
   * as a boardslide), meters pressing the nose and the tail, and the
   * sideways meters by name (SLIDE_NAMES: whether the nose or the tail
   * crossed over the rail, and which way the rider faced).
   */
  cameFrom: number;
  noseMeters: number;
  tailMeters: number;
  readonly slides: Float64Array;
}

/** A board's sideways slides, by RailTrack.slides index: board or lip, facing down the rail or back up it. */
const SLIDE_NAMES = ['backside boardslide', 'frontside boardslide', 'frontside lipslide', 'backside lipslide'] as const;

export interface ScoreState {
  /** A combo is live. */
  active: boolean;
  /** Its points so far, and its multiplier so far (shown as at least 1; see comboMult). */
  base: number;
  mult: number;
  /** Seconds left on its timer. */
  timer: number;
  /** 0..1 how hard the skier is carving at speed right now (flow), live combo or not. */
  flow: number;
  /** A cheat was on (or the tuning panel had changed a number) during the live combo. */
  tainted: boolean;
  /** Events, oldest first; the newest is events[(seq - 1) % length]. */
  readonly events: readonly ScoreEvent[];
  /** Events made so far (readers keep their own count of those seen). */
  seq: number;
  readonly counts: Map<string, number>;
  /** Butters counted in the live combo (at most CONFIG.score.butterComboMax score). */
  butters: number;
  readonly air: AirTrack;
  readonly rail: RailTrack;
  readonly butter: ButterTrack;
  readonly wall: WallTrack;
}

export function createScore(): ScoreState {
  const events: ScoreEvent[] = [];
  for (let i = 0; i < RING; i++) {
    events.push({ kind: 'trick', name: '', grabs: new Int16Array(MAX_GRABS), grabCount: 0, meters: 0, points: 0, landing: '', switchOut: false, repeat: 0, gain: 0, total: 0, tainted: false });
  }
  return {
    active: false,
    base: 0,
    mult: 0,
    timer: 0,
    flow: 0,
    tainted: false,
    events,
    seq: 0,
    counts: new Map(),
    butters: 0,
    air: {
      active: false,
      time: 0,
      flip: 0,
      spin: 0,
      lincoln: 0,
      total: 0,
      flipRuns: createRuns(),
      spinRuns: createRuns(),
      lincolnRuns: createRuns(),
      grab: new Float64Array(GRAB_ACTIONS.length),
      fromRail: false,
      rail: -1,
      x0: 0,
      z0: 0,
      switchTakeoff: false,
      butter: 0,
    },
    rail: { active: false, rail: -1, meters: 0, sideMeters: 0, switchMeters: 0, points: 0, turn: 0, cameFrom: 0, noseMeters: 0, tailMeters: 0, slides: new Float64Array(4) },
    butter: { active: false, end: 0, time: 0, turn: 0, runs: createRuns() },
    wall: { active: false, meters: 0, points: 0 },
  };
}

function createRuns(): Runs {
  return { dir: 0, start: 0, far: 0, startTotal: 0, farTotal: 0, count: 0, size: new Float64Array(MAX_RUNS), total: new Float64Array(MAX_RUNS), path: 0 };
}

function resetRuns(r: Runs): void {
  r.dir = 0;
  r.start = 0;
  r.far = 0;
  r.startTotal = 0;
  r.farTotal = 0;
  r.count = 0;
  r.path = 0;
}

/** One step: the axis has turned to `angle` (signed), and the whole rotation to `total`. */
function trackRuns(r: Runs, angle: number, total: number): void {
  if (r.dir === 0) {
    if (angle === r.start) return;
    r.dir = Math.sign(angle - r.start);
  } else if ((angle - r.far) * r.dir < 0) {
    if ((r.far - angle) * r.dir <= CONFIG.score.reverseMin / DEG) return;
    // Turned back far enough: that run is over, and the next goes back the other way from its furthest point.
    const size = r.far - r.start;
    r.path += Math.abs(size);
    if (r.count < MAX_RUNS) {
      r.size[r.count] = size;
      r.total[r.count] = r.farTotal - r.startTotal;
      r.count++;
    }
    r.start = r.far;
    r.startTotal = r.farTotal;
    r.dir = -r.dir;
  }
  r.far = angle;
  r.farTotal = total;
}

/** How far the axis turned: every run's size summed (radians), with the run going at `angle`. */
function runPath(r: Runs, angle: number): number {
  return r.path + Math.abs(angle - r.start);
}

/** Set by spinRuns: the degrees it counted over all the runs, and the direction of the first run counted (0: none). */
let counted = 0;
let firstDir = 0;

/**
 * A spin's runs named and counted ("360", "360 · reverse 180"): each run
 * counts whole `step`s of its size (or, when `whole`, of the whole rotation
 * during it, so a cork's tipped axis counts too), from `min` degrees, with
 * the `short` grace only on the run still going (at `angle`, the whole
 * rotation at `total`). Leaves the degrees counted in `counted`.
 */
function spinRuns(r: Runs, angle: number, total: number, whole: boolean, step: number, short: number, min: number): string {
  let text = '';
  let lastDir = 0;
  counted = 0;
  firstDir = 0;
  for (let i = 0; i <= r.count; i++) {
    const going = i === r.count;
    const size = going ? angle - r.start : r.size[i]!;
    const turn = whole ? (going ? total - r.startTotal : r.total[i]!) : Math.abs(size);
    const deg = steps(turn * DEG, step, going ? short : 0);
    if (deg < min) continue;
    const dir = Math.sign(size);
    if (text === '') firstDir = dir;
    text += text === '' ? `${deg}` : ` · ${dir !== lastDir ? 'reverse ' : ''}${deg}`;
    lastDir = dir;
    counted += deg;
  }
  return text;
}

/** The live combo's multiplier: at least 1, at most CONFIG.score.multMax. */
export function comboMult(sc: ScoreState): number {
  return Math.max(1, Math.min(CONFIG.score.multMax, sc.mult));
}

/** What the live combo would bank now. */
export function comboTotal(sc: ScoreState): number {
  return Math.round(sc.base * comboMult(sc));
}

/**
 * True when the landing just made on the snow came close to the crash
 * limits (sketchy), after `air` s in the air, from a rail if `fromRail`
 * (then the edges are checked however short the drop, as the landing does).
 * In powder the impact limit is powder's; a cased landing (see
 * CONFIG.landing.casePitchMax) is past pitchMax's share, so sketchy. A
 * landing on an airbag (milestone 17) always is: it can't crash, so it
 * scores half and adds no multiplier.
 */
export function sketchyLanding(s: SkierState, air: number, fromRail: boolean): boolean {
  const C = CONFIG.score;
  const L = TUNING.landing;
  const edges = air >= L.edgeCheckAir || fromRail;
  const impactMax = s.landPowder ? L.impactMax * L.powderImpact : L.impactMax;
  return (
    s.landSoft ||
    s.landPitch > C.sketchyPitch * L.pitchMax ||
    s.landImpact > C.sketchyImpact * impactMax ||
    (edges && (s.landRoll > C.sketchyRoll * L.rollMax || s.landSide > C.sketchySide * L.sideMax))
  );
}

/** The event `seq` (0 for the first ever), while it's still kept. */
export function scoreEvent(sc: ScoreState, seq: number): ScoreEvent | null {
  return seq >= 0 && seq < sc.seq && seq >= sc.seq - RING ? sc.events[seq % RING]! : null;
}

/** True while a cheat is on or the tuning panel has changed a number: a combo then can't set a best. */
export function cheatsOn(): boolean {
  return anyCheat() || configChanged();
}

/** Marks the live combo as ridden with cheats (call when a cheat or the tuning panel changes). */
export function taintCombo(sc: ScoreState): void {
  if (sc.active && cheatsOn()) sc.tainted = true;
}

// Scratch, so stepping never allocates.
const qDelta = new Quaternion();
const forward = new Vector3();
const DEG = 180 / Math.PI;
/** Sliding a rail: |sin| of the skis' angle to the direction of travel past this is sideways, and cos below minus this is switch. */
const SIDEWAYS = 0.7;

/**
 * After each fixed step (`prev` the state before it, `s` after): tracks
 * airs and rails, scores what ended, and runs the combo timer. `rails` and
 * `gaps` are the map's (BuiltMap.course.rails, BuiltMap.gaps).
 */
export function stepScore(sc: ScoreState, prev: SkierState, s: SkierState, rails: readonly RailShape[], gaps: Gaps, hf: Heightfield, dt: number): void {
  const C = CONFIG.score;
  if (s.bailed) {
    if (!prev.bailed) {
      if (sc.active) endWith(sc, 'lost');
      clearTracks(sc);
    }
    sc.flow = 0;
    return;
  }

  // Off a rail (an end, a pop, the snow rising over it): the slide scores.
  if (prev.rail >= 0 && s.rail !== prev.rail) endRail(sc, rails);
  // A butter: pressed on the snow; it scores when the press lets go or the skier pops out of it.
  const pressing = s.grounded && s.rail < 0 && s.butterAmount >= C.butterMin;
  if (pressing && sc.butter.active && s.butter !== sc.butter.end) endButter(sc);
  if (pressing) trackButter(sc.butter, prev, s, dt);
  else if (sc.butter.active) endButter(sc);
  // A wallride: on a wallride's wooden face, steep; it scores when the skis leave it.
  const onWall = s.grounded && s.rail < 0 && s.normal.y < Math.cos((C.wallrideAngle * Math.PI) / 180) && shapeSurfaceAt(hf, s.position.x, s.position.z) === SURFACE.wood;
  if (onWall) trackWall(sc.wall, s, dt);
  else if (sc.wall.active) endWall(sc);
  const wasAir = !prev.grounded;
  const inAir = !s.grounded;
  if (inAir && !wasAir) beginAir(sc, prev);
  if (wasAir && sc.air.active) {
    trackAir(sc.air, prev, s, inAir ? s.grab : prev.grab, dt);
    if (!inAir) {
      endAir(sc, s, s.rail >= 0);
      endGaps(sc, s, gaps);
    }
  }
  if (s.rail >= 0) {
    if (prev.rail !== s.rail) beginRail(sc, prev, s, rails);
    trackRail(sc.rail, s, dt);
    // Round a 3D rail: how far its up turns under the skis.
    if (s.rail3d && prev.rail === s.rail) sc.rail.turn += Math.acos(Math.min(1, prev.normal.dot(s.normal)));
  }

  sc.flow = 0;
  if (s.grounded && s.rail < 0) {
    sc.flow = smoothstep(C.flowLeanMin, C.flowLeanFull, Math.abs(s.lean)) * smoothstep(C.flowSpeedMin, C.flowSpeedFull, s.velocity.length());
  }
  if (!sc.active) return;
  if (s.rail >= 0) return; // the timer holds on a rail
  if (inAir) {
    // Drains slower, and can't run out mid-air.
    sc.timer = Math.max(Math.min(sc.timer, C.airFloor), sc.timer - C.airDrain * dt);
    return;
  }
  sc.base += C.flowPoints * sc.flow * dt;
  sc.timer -= dt * (1 - C.flowSlow * sc.flow);
  if (sc.timer <= 0) endWith(sc, 'bank');
}

/**
 * Before a respawn or a trip back to the top: banks the live combo if the
 * skier is riding the snow, and loses it if in the air or on a rail.
 */
export function endCombo(sc: ScoreState, s: SkierState): void {
  if (sc.active) endWith(sc, s.grounded && s.rail < 0 && !s.bailed ? 'bank' : 'lost');
  clearTracks(sc);
}

/**
 * Hit by a snowball (milestone 34, multiplayer): the live combo banks now,
 * whatever the skier is doing, and a trick still under way (an air, a rail,
 * a butter, a wallride) is dropped. Nothing else in the sim is touched.
 */
export function snowballCombo(sc: ScoreState): void {
  if (sc.active) endWith(sc, 'bank');
  clearTracks(sc);
}

/** Drops everything without a word (a new map, or scoring switched off). */
export function resetScore(sc: ScoreState): void {
  clearCombo(sc);
  clearTracks(sc);
}

function clearCombo(sc: ScoreState): void {
  sc.active = false;
  sc.base = 0;
  sc.mult = 0;
  sc.timer = 0;
  sc.flow = 0;
  sc.tainted = false;
  sc.counts.clear();
  sc.butters = 0;
}

function clearTracks(sc: ScoreState): void {
  sc.air.active = false;
  sc.rail.active = false;
  sc.butter.active = false;
  sc.wall.active = false;
}

/** True when the skis are going backwards (switch), from the body's heading and the velocity. */
function isSwitch(s: SkierState): boolean {
  const speed = s.velocity.length();
  if (speed < 2) return false;
  forward.set(0, 0, -1).applyQuaternion(s.orient);
  return forward.dot(s.velocity) < -0.5 * speed;
}

function beginAir(sc: ScoreState, prev: SkierState): void {
  const a = sc.air;
  a.active = true;
  a.time = 0;
  a.flip = 0;
  a.spin = 0;
  a.lincoln = 0;
  a.total = 0;
  resetRuns(a.flipRuns);
  resetRuns(a.spinRuns);
  resetRuns(a.lincolnRuns);
  a.grab.fill(0);
  a.fromRail = prev.rail >= 0;
  a.rail = prev.rail;
  a.x0 = prev.position.x;
  a.z0 = prev.position.z;
  a.switchTakeoff = isSwitch(prev);
  a.butter = prev.grounded && prev.rail < 0 && prev.butterAmount >= CONFIG.score.butterMin ? prev.butter : 0;
}

/** One step in the air: the trick rotation's change, in body axes, and the grab held. */
function trackAir(a: AirTrack, prev: SkierState, s: SkierState, grab: number, dt: number): void {
  a.time += dt;
  if (grab >= 0 && grab < a.grab.length) a.grab[grab]! += dt;
  qDelta.copy(prev.trick).invert().multiply(s.trick);
  if (qDelta.w < 0) qDelta.set(-qDelta.x, -qDelta.y, -qDelta.z, -qDelta.w);
  const sinHalf = Math.hypot(qDelta.x, qDelta.y, qDelta.z);
  if (sinHalf < 1e-9) return;
  const angle = 2 * Math.atan2(sinHalf, qDelta.w);
  const k = angle / sinHalf;
  a.flip += qDelta.x * k;
  a.spin += qDelta.y * k;
  a.lincoln += qDelta.z * k;
  a.total += angle;
  trackRuns(a.flipRuns, a.flip, a.total);
  trackRuns(a.spinRuns, a.spin, a.total);
  trackRuns(a.lincolnRuns, a.lincoln, a.total);
}

/** Whole steps of `step` degrees in `deg`, counting one that falls short by up to `short`. */
function steps(deg: number, step: number, short: number): number {
  return Math.floor((deg + short) / step) * step;
}

const MULTI = ['', '', 'double ', 'triple ', 'quad '];

/** "", "double ", ... "quad ", then "5x ", "6x "... */
function times(n: number): string {
  return n < MULTI.length ? MULTI[n]! : `${n}x `;
}

/**
 * On a board, "frontside " or "backside " for a spin turning `dir` (1 left,
 * -1 right, as the body sees it), taken off backwards (`fakie`) or not; ''
 * on skis. Frontside turns the chest toward the way the rider is going
 * first: for a regular rider (who faces the board's right) going forwards
 * that's a turn to the left.
 */
function side(dir: number, fakie: boolean): string {
  if (!RIDE.board || dir === 0) return '';
  return dir * (RIDE.goofy ? -1 : 1) * (fakie ? -1 : 1) > 0 ? 'frontside ' : 'backside ';
}

/** A loop about the skis' (or the board's) length turning `dir` (1 left): a Lincoln loop, or on a board a wildcat (over the heels) or a tamedog (over the toes). */
function loopName(dir: number): string {
  if (!RIDE.board) return 'Lincoln loop';
  // Rolling left tips the body over the board's left edge: the heels, riding regular.
  return dir * (RIDE.goofy ? -1 : 1) > 0 ? 'wildcat' : 'tamedog';
}

/** The air is over (on the snow, or onto a rail): name and score its trick. */
function endAir(sc: ScoreState, s: SkierState, toRail: boolean): void {
  const C = CONFIG.score;
  const a = sc.air;
  a.active = false;

  // Rotation. Onto or off a rail it counts in 90s (a slide lands sideways).
  // The axis that turned furthest (every run each way summed) names it.
  const railEnd = toRail || a.fromRail;
  const step = railEnd ? 90 : 180;
  const short = railEnd ? C.spinShort / 2 : C.spinShort;
  const minSpin = railEnd ? C.railSpinMin : 180;
  const spin = runPath(a.spinRuns, a.spin) * DEG;
  const flip = runPath(a.flipRuns, a.flip) * DEG;
  const lincoln = runPath(a.lincolnRuns, a.lincoln) * DEG;
  let rotation = '';
  let points = 0;
  if (spin >= flip && spin >= lincoln) {
    // Spinning: the whole rotation counts. Tipped off the spin's axis it's a
    // cork (mostly by a flip: ↑ or ↓) or a flat spin (mostly by a Lincoln loop: Q or E).
    const text = spinRuns(a.spinRuns, a.spin, a.total, true, step, short, minSpin);
    if (text !== '') {
      const tipped = Math.max(flip, lincoln) >= C.corkMin;
      const flat = tipped && lincoln > flip;
      rotation = `${side(firstDir, a.switchTakeoff)}${tipped ? (flat ? 'flat ' : 'cork ') : ''}${text}`;
      points = (counted / 180) * C.spinPoints * (1 + (tipped ? (flat ? C.flatBonus : C.corkBonus) : 0));
    }
  } else {
    // Flipping or looping: each run's whole turns, the first named with the spin ("Rodeo 540").
    const flipping = flip >= lincoln;
    const runs = flipping ? a.flipRuns : a.lincolnRuns;
    const angle = flipping ? a.flip : a.lincoln;
    const spun = spinRuns(a.spinRuns, a.spin, a.total, false, step, short, minSpin);
    const spunDeg = counted;
    const spunSide = spun !== '' ? side(firstDir, a.switchTakeoff) : '';
    let flips = 0;
    let lastDir = 0;
    for (let i = 0; i <= runs.count; i++) {
      const going = i === runs.count;
      const size = going ? angle - runs.start : runs.size[i]!;
      const n = Math.floor((Math.abs(size) * DEG + (going ? C.flipShort : 0)) / 360);
      if (n < 1) continue;
      const dir = Math.sign(size);
      const back = size > 0; // nose up
      if (rotation === '') {
        const withSpin = spun !== '' ? ` ${spun}` : '';
        rotation = flipping ? `${spunSide}${times(n)}${back ? (spun ? 'rodeo' : 'back flip') : spun ? 'misty' : 'front flip'}${withSpin}` : `${spunSide}${times(n)}${loopName(dir)}${withSpin}`;
      } else if (RIDE.board && !flipping) {
        rotation += ` · ${times(n)}${loopName(dir)}`;
      } else {
        rotation += flipping ? ` · ${times(n)}${back ? 'back flip' : 'front flip'}` : ` · ${dir !== lastDir ? 'reverse ' : ''}${times(n)}Lincoln loop`;
      }
      lastDir = dir;
      flips += n;
    }
    if (flips >= 1) {
      points = flips * (flipping ? C.flipPoints : C.lincolnPoints) + (spunDeg / 180) * C.spinPoints;
    } else if (!flipping) {
      // Lincoln-heavy with no loop finished: a flat spin of its whole rotation.
      const text = spinRuns(a.lincolnRuns, a.lincoln, a.total, true, step, short, minSpin);
      if (text !== '') {
        rotation = `flat ${text}`;
        points = (counted / 180) * C.spinPoints * (1 + C.flatBonus);
      }
    }
  }
  if (rotation !== '') rotation += a.fromRail ? ' off' : toRail ? ' on' : '';

  // Grabs held long enough, longest first.
  const ev = nextEvent(sc);
  ev.grabCount = 0;
  for (let i = 0; i < a.grab.length; i++) {
    const t = a.grab[i]!;
    if (t < C.grabMin) continue;
    points += C.grabPoints + C.grabHoldPoints * Math.min(t, C.grabHoldMax);
    let at = ev.grabCount;
    while (at > 0 && a.grab[ev.grabs[at - 1]!]! < t) at--;
    if (at >= MAX_GRABS) continue;
    for (let j = Math.min(ev.grabCount, MAX_GRABS - 1); j > at; j--) ev.grabs[j] = ev.grabs[j - 1]!;
    ev.grabs[at] = i;
    ev.grabCount = Math.min(ev.grabCount + 1, MAX_GRABS);
  }

  const trick = rotation !== '' || ev.grabCount > 0;
  if (!trick) {
    // Onto a rail with no trick: the slide scores. A big air is a jump; a small one is flow.
    if (toRail) return;
    if (a.time < C.jumpAir) {
      if (sc.active) sc.base += C.smallAirPoints * a.time;
      return;
    }
  }

  // The landing: onto a rail is clean by catching it; on the snow, close to the limits is sketchy.
  let landing: Landing = '';
  if (!toRail) {
    landing = s.landSoft ? 'airbag' : sketchyLanding(s, a.time, a.fromRail) ? 'sketchy' : 'clean';
  }
  const switchOut = !toRail && isSwitch(s);
  points += C.airPoints * a.time;
  if (trick && a.switchTakeoff) points *= 1 + C.switchBonus;
  if (switchOut) points *= 1 + C.switchBonus;
  points *= landing === 'clean' ? 1 + C.cleanBonus : landing === '' ? 1 : C.sketchyScale;

  const ollie = a.butter > 0 ? 'nollie' : a.butter < 0 ? 'ollie' : '';
  if (trick && ollie !== '') points *= 1 + C.ollieBonus;
  const move = ollie !== '' && rotation !== '' ? `${ollie} ${rotation}` : ollie || rotation;
  const name = !trick ? 'Air' : capitalize(`${a.switchTakeoff ? (RIDE.board ? 'fakie ' : 'switch ') : ''}${move}`);
  // The repeat key: the move and its grabs, whichever order they were held in.
  let key = name;
  for (let i = 0; i < a.grab.length; i++) if (a.grab[i]! >= C.grabMin) key += `|${GRAB_ACTIONS[i]}`;
  addTrick(sc, ev, key, name, points, trick && (landing === 'clean' || landing === ''));
  ev.meters = 0;
  ev.landing = landing;
  ev.switchOut = switchOut;
}

function beginRail(sc: ScoreState, prev: SkierState, s: SkierState, rails: readonly RailShape[]): void {
  const r = sc.rail;
  r.active = true;
  r.rail = s.rail;
  r.meters = 0;
  r.sideMeters = 0;
  r.switchMeters = 0;
  r.points = 0;
  r.turn = 0;
  r.noseMeters = 0;
  r.tailMeters = 0;
  r.slides.fill(0);
  r.cameFrom = 0;
  const shape = rails[s.rail];
  if (!RIDE.board || !shape) return;
  // Which side of the rail the rider came onto it from: moving across it,
  // the side they came from; else the side of its line they were on; else
  // straight down its line.
  railFrame(shape, s.railS, railPoint, railDirection);
  const rx = -railDirection.z;
  const rz = railDirection.x;
  const across = Math.hypot(rx, rz) || 1;
  const lateral = (prev.velocity.x * rx + prev.velocity.z * rz) / across;
  const offset = ((prev.position.x - railPoint.x) * rx + (prev.position.z - railPoint.z) * rz) / across;
  if (Math.abs(lateral) > CAME_ACROSS) r.cameFrom = lateral > 0 ? -1 : 1;
  else if (Math.abs(offset) > CAME_OFF) r.cameFrom = offset > 0 ? 1 : -1;
}

/** Moving across a rail faster than this (m/s) as a board catches it says which side it came from; else being further than CAME_OFF (m) off its line does. */
const CAME_ACROSS = 0.6;
const CAME_OFF = 0.06;
const railPoint = new Vector3();
const railDirection = new Vector3();

function trackRail(r: RailTrack, s: SkierState, dt: number): void {
  if (!r.active) return;
  const C = CONFIG.score;
  const m = Math.abs(s.railSpeed) * dt;
  const scored = Math.max(0, Math.min(m, C.railMax - r.meters));
  // The skis' angle to the direction of travel along the rail.
  const angle = s.railAngle + (s.railSpeed < 0 ? Math.PI : 0);
  const sideways = Math.abs(Math.sin(angle)) > SIDEWAYS;
  const sw = Math.cos(angle) < -SIDEWAYS;
  r.meters += m;
  if (sideways) r.sideMeters += m;
  if (sw) r.switchMeters += m;
  if (RIDE.board) {
    if (s.butterAmount >= C.butterMin) {
      if (s.butter > 0) r.noseMeters += m;
      else if (s.butter < 0) r.tailMeters += m;
    }
    if (sideways) {
      // Which end crossed over the rail: the nose, if it points to the side away from where the rider came from (a boardslide).
      const noseSide = Math.sin(s.railAngle) > 0 ? -1 : 1;
      const board = r.cameFrom === 0 || noseSide !== r.cameFrom;
      // Facing down the rail: the chest (the board's right, regular; its left, goofy) along the travel.
      const chest = s.railAngle + (RIDE.goofy ? Math.PI / 2 : -Math.PI / 2);
      const down = Math.cos(chest - (s.railSpeed < 0 ? Math.PI : 0)) > 0;
      r.slides[board ? (down ? 0 : 1) : down ? 2 : 3]! += m;
    }
  }
  r.points += scored * C.railPoints * (sideways ? C.railSideways : 1) * (sw ? C.railSwitch : 1);
}

/** The slide in progress ("Rail slide", "Switch box 50-50"), or '' when not on a rail or not past railMin yet. */
export function liveSlide(sc: ScoreState, rails: readonly RailShape[]): string {
  const r = sc.rail;
  return r.active && r.meters >= CONFIG.score.railMin ? slideName(r, rails) : '';
}

function slideName(r: RailTrack, rails: readonly RailShape[]): string {
  const shape = rails[r.rail];
  const what = shape ? LOOK_NAMES[shape.look] : 'rail';
  if (RIDE.board) return boardSlideName(r, what);
  const style = r.sideMeters * 2 > r.meters ? 'slide' : '50-50';
  return capitalize(`${r.switchMeters * 2 > r.meters ? 'switch ' : ''}${what} ${style}`);
}

/** A board's slide: "Backside rail boardslide", "Box 50-50", "Fakie rail nose press". */
function boardSlideName(r: RailTrack, what: string): string {
  if (r.sideMeters * 2 > r.meters) {
    let best = 0;
    for (let i = 1; i < r.slides.length; i++) if (r.slides[i]! > r.slides[best]!) best = i;
    const [facing, slide] = SLIDE_NAMES[best]!.split(' ');
    return capitalize(`${facing} ${what} ${slide}`);
  }
  const style = r.noseMeters * 2 > r.meters ? 'nose press' : r.tailMeters * 2 > r.meters ? 'tail press' : '50-50';
  return capitalize(`${r.switchMeters * 2 > r.meters ? 'fakie ' : ''}${what} ${style}`);
}

/** What a slide on each look is called. */
const LOOK_NAMES: Record<RailStyle | BoxStyle, string> = {
  metal: 'rail',
  handrail: 'handrail',
  log: 'log',
  wood: 'box',
  ledge: 'ledge',
  bench: 'bench',
  rock: 'rock',
  stump: 'stump',
  tube: 'tube',
  table: 'table',
  barrels: 'barrel',
  spool: 'spool',
  planter: 'planter',
  barrier: 'barrier',
  car: 'car',
  dumpster: 'dumpster',
  hydrant: 'hydrant',
  bin: 'bin',
  newsBox: 'news box',
  bollards: 'bollard',
  bikeRack: 'bike rack',
  shelter: 'shelter',
  bus: 'bus',
  tram: 'tram',
  plow: 'plow',
  parapet: 'parapet',
  loop: 'rail',
  corkscrew: 'rail',
};

function endRail(sc: ScoreState, rails: readonly RailShape[]): void {
  const r = sc.rail;
  if (!r.active) return;
  r.active = false;
  const C = CONFIG.score;
  if (r.meters < C.railMin) return;
  const name = slideName(r, rails);
  const ev = nextEvent(sc);
  ev.grabCount = 0;
  addTrick(sc, ev, name, name, r.points, true);
  ev.meters = r.meters;
  ev.landing = '';
  ev.switchOut = false;
  // All the way round a loop or a corkscrew: a trick of its own, like a gap.
  const shape = rails[r.rail];
  if (shape?.ups && r.turn * DEG >= C.loopTurn) {
    if (shape.look === 'corkscrew') addGap(sc, 'Corkscrew', C.corkscrewPoints, false);
    else addGap(sc, 'Loop', C.loopPoints, false);
  }
}

function trackWall(w: WallTrack, s: SkierState, dt: number): void {
  const C = CONFIG.score;
  if (!w.active) {
    w.active = true;
    w.meters = 0;
    w.points = 0;
  }
  const m = s.velocity.length() * dt;
  w.points += Math.max(0, Math.min(m, C.wallrideMax - w.meters)) * C.wallridePoints;
  w.meters += m;
}

/** Off a wallride's face: "Wallride" if it rode far enough. */
function endWall(sc: ScoreState): void {
  const w = sc.wall;
  w.active = false;
  if (w.meters < CONFIG.score.wallrideMin) return;
  const ev = nextEvent(sc);
  ev.grabCount = 0;
  addTrick(sc, ev, 'Wallride', 'Wallride', w.points, true);
  ev.meters = w.meters;
  ev.landing = '';
  ev.switchOut = false;
}

function trackButter(b: ButterTrack, prev: SkierState, s: SkierState, dt: number): void {
  if (!b.active) {
    b.active = true;
    b.end = s.butter;
    b.time = 0;
    b.turn = 0;
    resetRuns(b.runs);
  }
  b.time += dt;
  if (prev.grounded && prev.rail < 0) {
    b.turn += wrapAngle(s.yaw - prev.yaw);
    trackRuns(b.runs, b.turn, 0);
  }
}

/**
 * The butter's name so far: "Tail butter 180", "Tail butter 180 · reverse
 * 180", or "Nose press" with no pivot counted, or '' too short to count.
 * Leaves the pivot's degrees in `counted`.
 */
function butterName(b: ButterTrack): string {
  const C = CONFIG.score;
  const pivot = spinRuns(b.runs, b.turn, 0, false, 180, C.spinShort, 180);
  const what = b.end > 0 ? 'Nose' : 'Tail';
  if (pivot !== '') return `${what} butter ${pivot}`;
  return b.time >= C.butterPressMin ? `${what} press` : '';
}

/** The butter in progress (for the HUD), or '' when not pressing, not counting yet, or past the combo's butterComboMax. */
export function liveButter(sc: ScoreState): string {
  if (sc.active && sc.butters >= CONFIG.score.butterComboMax) return '';
  return sc.butter.active ? butterName(sc.butter) : '';
}

/**
 * A press let go (or popped out of): a pivot of 180 or more, or a press
 * held long enough, is a trick, worth at most butterPointsMax, and only the
 * combo's first butterComboMax butters count.
 */
function endButter(sc: ScoreState): void {
  const b = sc.butter;
  b.active = false;
  const C = CONFIG.score;
  const name = butterName(b);
  if (name === '') return;
  // Past butterComboMax butters in one combo, another one doesn't count at all.
  if (sc.active && sc.butters >= C.butterComboMax) return;
  const deg = counted;
  const points = Math.min(C.butterPointsMax, (deg / 180) * C.butterSpinPoints + C.butterPressPoints * Math.min(b.time, C.butterPressMax));
  const ev = nextEvent(sc);
  ev.grabCount = 0;
  addTrick(sc, ev, name, name, points, true);
  sc.butters++;
  ev.meters = 0;
  ev.landing = '';
  ev.switchOut = false;
}

/**
 * The air just ended (endAir has scored its trick): the gaps it cleared,
 * each a trick of its own on its own line. A map's named gap stands in for
 * the plain "Gap" of the jump it overlaps. A sketchy landing scores half and
 * adds no multiplier, as for any trick.
 */
function endGaps(sc: ScoreState, s: SkierState, gaps: Gaps): void {
  const C = CONFIG.score;
  const a = sc.air;
  const toRail = s.rail >= 0;
  const x1 = s.position.x;
  const z1 = s.position.z;
  const sketchy = !toRail && sketchyLanding(s, a.time, a.fromRail);
  let named = false;
  for (const g of gaps.zones) {
    if (!g.named || !clearsZone(g, a.x0, a.z0, x1, z1)) continue;
    named = true;
    addGap(sc, g.name, g.points, sketchy, s.landSoft);
  }
  if (!named) {
    for (const g of gaps.zones) {
      if (g.named || !clearsZone(g, a.x0, a.z0, x1, z1)) continue;
      addGap(sc, g.name, g.points, sketchy, s.landSoft);
      break;
    }
  }
  if (toRail && a.rail >= 0 && s.rail !== a.rail) addGap(sc, 'Transfer', C.transferPoints, false);
  if (crossesFence(gaps, a.x0, a.z0, x1, z1)) addGap(sc, 'Fence hop', C.hopPoints, sketchy, s.landSoft);
}

/** A gap cleared: a trick of its own, its points halved by a sketchy landing (and then no multiplier). */
function addGap(sc: ScoreState, name: string, points: number, sketchy: boolean, airbag = false): void {
  const ev = nextEvent(sc);
  ev.grabCount = 0;
  addTrick(sc, ev, name, name, sketchy ? points * CONFIG.score.sketchyScale : points, !sketchy);
  ev.meters = 0;
  ev.landing = airbag ? 'airbag' : sketchy ? 'sketchy' : '';
  ev.switchOut = false;
}

/** Claims the next event slot (filled by the caller). */
function nextEvent(sc: ScoreState): ScoreEvent {
  return sc.events[sc.seq % RING]!;
}

/**
 * Adds a trick to the combo (starting one if none is live): points, the
 * multiplier (`gains`: a clean trick, not a plain jump or a sketchy landing)
 * and a timer top-up, each scaled down for a repeat. Fills and publishes `ev`.
 */
function addTrick(sc: ScoreState, ev: ScoreEvent, key: string, name: string, points: number, gains: boolean): void {
  const C = CONFIG.score;
  if (!sc.active) {
    clearCombo(sc);
    sc.active = true;
  }
  if (cheatsOn()) sc.tainted = true;
  const n = sc.counts.get(key) ?? 0;
  sc.counts.set(key, n + 1);
  const f = C.repeatScale ** n;
  const pts = Math.round(points * f);
  const gain = gains && f >= C.multGainMin ? f : 0;
  sc.base += pts;
  sc.mult = Math.min(C.multMax, sc.mult + gain);
  sc.timer = Math.max(sc.timer, C.comboTime * C.repeatRefill ** n);
  ev.kind = 'trick';
  ev.name = name;
  ev.points = pts;
  ev.repeat = n;
  ev.gain = gain;
  ev.total = 0;
  ev.tainted = sc.tainted;
  sc.seq++;
}

/** Ends the live combo: banked (the timer ran out, or a respawn on the snow) or lost (a crash). */
function endWith(sc: ScoreState, kind: 'bank' | 'lost'): void {
  if (cheatsOn()) sc.tainted = true;
  const ev = nextEvent(sc);
  ev.kind = kind;
  ev.name = '';
  ev.grabCount = 0;
  ev.meters = 0;
  ev.points = 0;
  ev.landing = '';
  ev.switchOut = false;
  ev.repeat = 0;
  ev.gain = 0;
  ev.total = comboTotal(sc);
  ev.tainted = sc.tainted;
  sc.seq++;
  clearCombo(sc);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
