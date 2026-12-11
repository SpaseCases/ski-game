import { CONFIG } from '../config.ts';
import { isPadCode } from './gamepad.ts';
import { ACTIONS, DEFAULT_BINDINGS, DEFAULT_PAD_BINDINGS, type Action, type Bindings } from './input.ts';
import { nameProblem } from './playerName.ts';
import { readStored, writeStored } from './storage.ts';

// Player settings, saved locally as one versioned JSON entry. Anything
// missing or malformed falls back to its default, so a wiped or blocked
// storage just means the defaults. A `?quality=low` URL parameter overrides
// the saved preset for that visit, for testing.

export type Quality = 'auto' | 'low' | 'medium' | 'high';
export const QUALITIES: readonly Quality[] = ['auto', 'low', 'medium', 'high'];
/** A fixed preset (Auto picks among them, see CONFIG.quality.auto). */
export type Preset = Exclude<Quality, 'auto'>;

/** "Pop with": the pop action's own key, or the up key. */
export type PopWith = 'pop' | 'up';

/** The game camera (milestone 18): the chase camera, or first person from the skier's eye. */
export type CameraView = 'chase' | 'first';
/** First person in the air: the view locked to the head (it turns as the body does), or level along the flight path. */
export type FirstAir = 'head' | 'level';

/** Keys per action: a main key and an optional second one. */
export const KEY_SLOTS = 2;

export interface Settings {
  quality: Quality;
  /** 0..1. Saved now; sound arrives in milestone 7. */
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  /** Combo scoring and its HUD (GAME_DESIGN.md, Scoring); off, nothing is scored or shown. */
  score: boolean;
  /** After a crash, lie in the snow until the respawn key is pressed, instead of respawning by itself. */
  crashWait: boolean;
  /** Which key crouches and pops: the pop action's key (Space), or ↑, which then also front-flips (see Keyboard.setPopWithUp). */
  popWith: PopWith;
  /** Chase camera or first person (the camera key switches, and it's remembered). */
  camera: CameraView;
  /** What first person does in the air. */
  firstAir: FirstAir;
  /** The small trail map in the HUD's corner (milestone 21): shown, or hidden with the trail-map key (or in Settings, since milestone 29). */
  cornerMap: boolean;
  /** Milestone 29: left and right swap on the snow while riding switch (sim/tuning.ts STEER). Off by default. */
  invertSwitch: boolean;
  /**
   * The rung of CONFIG.quality.auto.rungs that Auto settled on (0 = Low, the
   * bottom; milestone 29), where the next visit starts. Before milestone 29
   * it was `autoRung`, counted from the top: that's no longer read, so an
   * older save starts on Low once.
   */
  autoLevel: number;
  /** Milestone 38: "Ride with others" on the map select: picking a map quick-joins a lobby. On by default (a save without it reads as on); turned off, it stays off. */
  rideWithOthers: boolean;
  /** The name scores post under on the online leaderboards (see core/playerName.ts), or '' for none: then nothing posts. */
  name: string;
  /** The developer's code (milestone 24, core/devUnlock.ts), saved on the developer's computer; '' everywhere else. */
  devCode: string;
  bindings: Bindings;
  /** The controller's buttons (milestone 26): core/gamepad.ts codes, up to KEY_SLOTS per action like the keys. Missing in older saves: the defaults. */
  padBindings: Bindings;
}

const KEY = 'settings.v1';
/** Before settings.v1 only the quality preset was saved, under this key. */
const OLD_QUALITY_KEY = 'quality';

function isQuality(value: unknown): value is Quality {
  return typeof value === 'string' && (QUALITIES as readonly string[]).includes(value);
}

export function defaultSettings(): Settings {
  return { quality: 'auto', masterVolume: 0.8, sfxVolume: 0.8, muted: false, score: true, crashWait: false, popWith: 'pop', camera: 'chase', firstAir: 'head', cornerMap: true, invertSwitch: false, autoLevel: 0, rideWithOthers: true, name: '', devCode: '', bindings: { ...DEFAULT_BINDINGS }, padBindings: { ...DEFAULT_PAD_BINDINGS } };
}

/** The saved settings, or the defaults for anything not saved (or unreadable). */
export function loadSettings(): Settings {
  const out = defaultSettings();
  let saved: Record<string, unknown> = {};
  try {
    const raw = readStored(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>;
  } catch {
    // Corrupt entry: keep the defaults.
  }
  const quality = saved.quality ?? readStored(OLD_QUALITY_KEY);
  if (isQuality(quality)) out.quality = quality;
  out.masterVolume = unit(saved.masterVolume, out.masterVolume);
  out.sfxVolume = unit(saved.sfxVolume, out.sfxVolume);
  if (typeof saved.muted === 'boolean') out.muted = saved.muted;
  if (typeof saved.score === 'boolean') out.score = saved.score;
  if (typeof saved.crashWait === 'boolean') out.crashWait = saved.crashWait;
  if (saved.popWith === 'pop' || saved.popWith === 'up') out.popWith = saved.popWith;
  if (saved.camera === 'chase' || saved.camera === 'first') out.camera = saved.camera;
  if (saved.firstAir === 'head' || saved.firstAir === 'level') out.firstAir = saved.firstAir;
  if (typeof saved.cornerMap === 'boolean') out.cornerMap = saved.cornerMap;
  if (typeof saved.invertSwitch === 'boolean') out.invertSwitch = saved.invertSwitch;
  if (typeof saved.autoLevel === 'number' && Number.isInteger(saved.autoLevel)) out.autoLevel = clampRung(saved.autoLevel);
  if (typeof saved.rideWithOthers === 'boolean') out.rideWithOthers = saved.rideWithOthers;
  if (typeof saved.name === 'string' && nameProblem(saved.name) === null) out.name = saved.name;
  if (typeof saved.devCode === 'string' && saved.devCode.length <= 200) out.devCode = saved.devCode;
  out.bindings = readBindings(saved.bindings, DEFAULT_BINDINGS, (k) => k !== 'Escape' && !isPadCode(k));
  out.padBindings = readBindings(saved.padBindings, DEFAULT_PAD_BINDINGS, isPadCode);
  return out;
}

export function saveSettings(s: Settings): void {
  writeStored(KEY, JSON.stringify(s));
}

/** The preset named in the URL (?quality=low), which wins over the saved one for this visit. */
export function urlQuality(): Quality | null {
  const q = new URLSearchParams(window.location.search).get('quality');
  return isQuality(q) ? q : null;
}

function unit(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

/**
 * Saved bindings (keys, or since milestone 26 pad buttons, each set with its
 * own defaults and its own test for a code it may hold), checked: each
 * action keeps its saved keys if they're a
 * list of up to KEY_SLOTS key codes (none: unbound by a swap), else its
 * defaults, so an action added in a later version gets its default key,
 * minus any key the saved bindings already use (a player who moved
 * something onto it keeps their key, and the new action starts unbound
 * there). A key may belong to one action only; if saved data breaks that,
 * the defaults are used.
 */
function readBindings(value: unknown, defaults: Bindings, codeOk: (code: string) => boolean): Bindings {
  if (!value || typeof value !== 'object') return { ...defaults };
  const saved = value as Record<string, unknown>;
  const out = { ...defaults };
  const taken = new Set<string>();
  const missing: Action[] = [];
  for (const action of ACTIONS) {
    const keys = saved[action];
    if (Array.isArray(keys) && keys.length <= KEY_SLOTS && keys.every((k) => typeof k === 'string' && k !== '' && codeOk(k))) {
      out[action] = keys as string[];
      for (const k of keys as string[]) taken.add(k);
    } else {
      missing.push(action);
    }
  }
  for (const action of missing) out[action] = defaults[action].filter((k) => !taken.has(k));
  const seen = new Set<string>();
  for (const action of ACTIONS) {
    for (const code of out[action]) {
      if (seen.has(code)) return { ...defaults };
      seen.add(code);
    }
  }
  return out;
}

/** What a rebinding did to another action, if anything. */
export interface Displaced {
  action: Action;
  /** The key that action has now in place of the one taken (null: none). */
  now: string | null;
  /** True when that action is left with no key at all. */
  unbound: boolean;
}

/**
 * Puts key `code` in `action`'s slot `slot` (0 main, 1 second). If another
 * action had the key, the two swap: it gets this slot's old key, or loses the
 * key if this slot was empty (its second key, if any, moves up to be its
 * main one). Returns new bindings and what happened to the other action.
 */
export function assignKey(bindings: Bindings, action: Action, slot: number, code: string): { bindings: Bindings; displaced: Displaced | null } {
  const out: Record<Action, string[]> = {} as Record<Action, string[]>;
  for (const a of ACTIONS) out[a] = [...bindings[a]];
  const mine = out[action];
  const old = mine[slot] ?? null;
  if (old === code) return { bindings: out, displaced: null };

  let displaced: Displaced | null = null;
  for (const other of ACTIONS) {
    const keys = out[other];
    const at = keys.indexOf(code);
    if (at < 0) continue;
    if (other === action) {
      // Already this action's other slot: the two slots swap.
      if (old !== null) keys[at] = old;
      else keys.splice(at, 1);
      break;
    }
    if (old !== null && !keys.includes(old)) keys[at] = old;
    else keys.splice(at, 1);
    displaced = { action: other, now: old, unbound: keys.length === 0 };
    break;
  }
  const slotNow = Math.min(slot, mine.length);
  if (slotNow < mine.length) mine[slotNow] = code;
  else mine.push(code);
  return { bindings: out, displaced };
}

/** Removes `action`'s second key (the main key can only be replaced, never removed). */
export function clearSecondKey(bindings: Bindings, action: Action): Bindings {
  const first = bindings[action][0];
  return { ...bindings, [action]: first ? [first] : [] };
}

/** What a quality setting draws: the preset for the view, the preset for the detail, and a pixel ratio cap. */
export interface QualityLevel {
  /** Distance, fog and haze. */
  view: Preset;
  /** Decoration and the snow effects' budget. */
  detail: Preset;
  /** Most pixels per CSS pixel (the screen's own ratio, capped). */
  pixelRatio: number;
}

/** A rung of Auto's ladder, kept in range. */
export function clampRung(rung: number): number {
  return Math.min(CONFIG.quality.auto.rungs.length - 1, Math.max(0, Math.round(rung)));
}

/** What quality `q` draws now; Auto's depends on the rung it's on. */
export function qualityLevel(q: Quality, autoRung: number): QualityLevel {
  if (q === 'auto') return CONFIG.quality.auto.rungs[clampRung(autoRung)]!;
  return { view: q, detail: q, pixelRatio: CONFIG.quality.pixelRatio[q] };
}

/**
 * The renderer's pixel ratio for a level on this screen: the screen's own,
 * capped by the level and on a phone by CONFIG.quality.phone. A level's
 * ratio under 1 is a render scale (Low's 0.75) and is used as it is, on any
 * screen; exactly 1 draws 1.
 */
export function pixelRatioFor(level: QualityLevel): number {
  if (level.pixelRatio < 1) return level.pixelRatio;
  return level.pixelRatio === 1 ? 1 : Math.min(level.pixelRatio, phoneCap(), Math.max(1, window.devicePixelRatio || 1));
}

/** The phone cap (milestone 36), worked out once: a touch screen with a short side under CONFIG.quality.phone.shortSide; Infinity elsewhere. */
let phoneRatio: number | null = null;
function phoneCap(): number {
  if (phoneRatio === null) {
    const p = CONFIG.quality.phone;
    let phone = false;
    try {
      phone = window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < p.shortSide;
    } catch {
      phone = false;
    }
    phoneRatio = phone ? p.pixelRatio : Infinity;
  }
  return phoneRatio;
}

/** True when two levels draw the same on this screen (a rung that only lowers the pixel ratio changes nothing at ratio 1). */
export function sameLevel(a: QualityLevel, b: QualityLevel): boolean {
  return a.view === b.view && a.detail === b.detail && pixelRatioFor(a) === pixelRatioFor(b);
}

/** Whether quality `q` asks for smooth edges (antialiasing). Auto never goes above Medium. */
export function wantsAntialias(q: Quality): boolean {
  return q !== 'auto' && CONFIG.quality.antialias[q];
}

/** How far (m) a preset draws the world, where its haze starts, and where the haze is complete. */
export function viewRange(q: Preset): { far: number; fogStart: number; hazeEnd: number } {
  return { far: CONFIG.quality.viewDistance[q], fogStart: CONFIG.quality.fogStart[q], hazeEnd: CONFIG.quality.hazeEnd[q] };
}

/** Share (0..1) of scenery decoration a preset draws. Solid decoration is always drawn. */
export function decorDensity(q: Preset): number {
  return CONFIG.quality.decorDensity[q];
}

/** What a preset gives the snow effects: see CONFIG.snowFx. */
export interface SnowBudget {
  particles: number;
  rate: number;
  trackPoints: number;
  trackLife: number;
  ridgeRange: number;
  /** Falling flakes at full snowfall. */
  flakes: number;
}

export function snowBudget(q: Preset): SnowBudget {
  const f = CONFIG.snowFx;
  return { particles: f.particles[q], rate: f.rate[q], trackPoints: f.trackPoints[q], trackLife: f.trackLife[q], ridgeRange: f.ridgeRange[q], flakes: f.flakes[q] };
}
