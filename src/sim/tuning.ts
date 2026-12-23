import { CONFIG } from '../config.ts';
import type { BoardId } from '../core/boards.ts';

// The numbers the simulation actually runs on. CONFIG (config.ts, edited
// live by the tuning panel) is the base; TUNING is that base times the ski's
// multipliers (CONFIG.skis) times every cheat that's on. It's rebuilt only
// when one of those changes, never per frame. With no ski multipliers and
// every cheat off it equals CONFIG exactly (a number times 1 is itself), so
// the headless sim tools, which read CONFIG, get the same results.

/** The cheats that scale numbers (each names its multipliers in CONFIG.cheats). */
export type ScaleCheat = keyof typeof CONFIG.cheats;
export type CheatId = ScaleCheat | 'noCrashes';

export const CHEAT_IDS: readonly CheatId[] = ['lowGravity', 'superFast', 'moonJump', 'slowMotion', 'noCrashes', 'turboSpins'];

/** Which cheats are on. Never saved: every visit starts with them off. */
export const CHEATS: Record<CheatId, boolean> = {
  lowGravity: false,
  superFast: false,
  moonJump: false,
  slowMotion: false,
  noCrashes: false,
  turboSpins: false,
};

/** The CONFIG blocks the simulation reads. */
const BLOCKS = ['sim', 'skier', 'air', 'landing', 'rails', 'bail', 'slalom', 'giantSlalom'] as const;
type Block = (typeof BLOCKS)[number];
export type Tuning = { [B in Block]: (typeof CONFIG)[B] };
/** Multipliers for some numbers of some blocks; any left out are 1. */
export type Scale = { [B in Block]?: { [K in keyof (typeof CONFIG)[B]]?: number } };

type Numbers = Record<string, number>;

/** config.ts's values as loaded, before the tuning panel touches CONFIG. */
const ORIGINAL = structuredClone(CONFIG);

export const TUNING = {} as Tuning;
for (const b of BLOCKS) (TUNING as Record<Block, Numbers>)[b] = { ...(CONFIG[b] as Numbers) };

/** The ski's multipliers (the park ski's are all 1). */
let skiScale: Scale = {};

/**
 * What the rider stands on (milestone 22): skis, or a snowboard with the
 * left foot forward (regular) or the right (goofy). The sim reads it for
 * the board's two edges and its rail presses; scoring names tricks by it;
 * the view draws the board and its poses. On a board the board type's
 * block (CONFIG.boards[type]) scales the numbers in place of the ski's.
 */
export const RIDE: { board: boolean; goofy: boolean; type: BoardId } = { board: false, goofy: false, type: 'park' };

/**
 * Steering (milestone 29): with `invertSwitch` on (Settings, off by
 * default), left and right swap on the snow while riding switch (see
 * SkierState.ridingSwitch). Spins in the air and turning on rails keep the
 * keys' own way. Off, the sim is exactly as before.
 */
export const STEER: { invertSwitch: boolean } = { invertSwitch: false };

/** Rides on a ski: pass its block from CONFIG.skis (the same object, so the tuning panel's edits to it apply). */
export function setSkiScale(scale: Scale): void {
  skiScale = scale;
  rebuildTuning();
}

/** Rides a snowboard (regular, or goofy; of that type, else the one ridden last) or, with `board` false, the ski set by setSkiScale. */
export function setRide(board: boolean, goofy: boolean, type: BoardId = RIDE.type): void {
  RIDE.board = board;
  RIDE.goofy = board && goofy;
  RIDE.type = type in CONFIG.boards ? type : 'park';
  rebuildTuning();
}

export function setCheat(id: CheatId, on: boolean): void {
  CHEATS[id] = on;
  rebuildTuning();
}

/** Recomputes TUNING from CONFIG, the ski and the cheats. Call after any of them changes. */
export function rebuildTuning(): void {
  for (const b of BLOCKS) {
    const base = CONFIG[b] as Numbers;
    const out = (TUNING as Record<Block, Numbers>)[b];
    const ski = (RIDE.board ? (CONFIG.boards[RIDE.type] as Scale) : skiScale)[b] as Numbers | undefined;
    for (const key in base) {
      let v = base[key]! * (ski?.[key] ?? 1);
      for (const id in CONFIG.cheats) {
        if (!CHEATS[id as ScaleCheat]) continue;
        const m = (CONFIG.cheats[id as ScaleCheat] as Scale)[b] as Numbers | undefined;
        if (m?.[key] !== undefined) v *= m[key];
      }
      out[key] = v;
    }
  }
}

/** True while any cheat is on. */
export function anyCheat(): boolean {
  return CHEAT_IDS.some((id) => CHEATS[id]);
}

/**
 * The numbers that count as cheating when changed (milestone 44): every block
 * src/sim/ reads. Looks, camera, sound, weather and quality never count, so a
 * season or a preset can't mark scores. A new CONFIG read in src/sim/ goes
 * here too (tools/sim/cheats.ts checks each). render, mp and dev hold looks
 * as well, so only the keys the sim reads are named.
 */
const GAMEPLAY: readonly string[] = [
  ...BLOCKS, 'skis', 'boards', 'cheats', 'score', 'checkpoints', 'airbag', 'avalanche', 'lift', 'obstacleBox',
  'dev.flight', 'dev.shot', 'mp.knock', 'mp.knockUp', 'mp.knockSpin',
  'render.brakeLean', 'render.brakeTwist', 'render.leanBodyShare', 'render.crouchAngulation', 'render.hipShift',
];

function at(root: unknown, path: string): unknown {
  return path.split('.').reduce((o, k) => (o as Record<string, unknown>)[k], root);
}

/** True when the tuning panel has changed a gameplay number from config.ts's. */
export function configChanged(): boolean {
  return !GAMEPLAY.every((path) => sameValues(at(CONFIG, path), at(ORIGINAL, path)));
}

/** Puts every number back to config.ts's, and rebuilds TUNING. */
export function resetConfig(): void {
  restore(CONFIG as unknown as Record<string, unknown>, ORIGINAL as unknown as Record<string, unknown>);
  rebuildTuning();
}

function sameValues(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return a === b;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  for (const key in rb) if (!sameValues(ra[key], rb[key])) return false;
  return true;
}

function restore(into: Record<string, unknown>, from: Record<string, unknown>): void {
  for (const key in from) {
    const v = from[key];
    if (typeof v === 'object' && v !== null) restore(into[key] as Record<string, unknown>, v as Record<string, unknown>);
    else into[key] = v;
  }
}
