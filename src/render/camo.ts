// Generated prints (milestone 37): Camo, a woodland camo in the garment's own
// two colors, and So Faded, a soft, blurred brown camo with long tan streaks
// running across it on the diagonal (Case's own jacket's colorway, made in
// the game's own colors and code). Each is a shade per square of the
// garment's panels (render/wearPanels.ts), so the rig paints it on the same
// split faces as a painted garment and the wear editor can start a slot
// from it. Made once per garment and kept (the squares never change; only
// the colors they map to do). Kept free of imports but wearPanels' (no
// imports either): it sits in the chunk the pose gallery shares.

import { wearPanels, type WearGarment } from './wearPanels.ts';

export type PrintKind = 'camo' | 'faded' | 'sweater';

/**
 * So Faded's browns, darkest first: a deep chocolate, the base brown, two
 * lighter browns and the tan of the streaks. A garment in it ignores its
 * Locker colors.
 */
export const FADED_COLORS: readonly string[] = ['#3a2a20', '#4a3426', '#5d4432', '#7a5c43', '#a3825f'];
/** So Faded's trims: the darker cuff tabs, the pockets' zipped panels, and the hood's light grey lining. */
export const FADED_CUFF = '#30231a';
export const FADED_POCKET = '#43301f';
export const FADED_LINING = '#b5b0a6';

/**
 * The holiday sweater (the 2026 holiday gift, core/gifts.ts): an ugly
 * Christmas sweater knit in its own colors, a garment in it ignores its
 * Locker colors. Red, white, green, gold (the trees' stars), brown (their
 * trunks).
 */
export const SWEATER_COLORS: readonly string[] = ['#b8282e', '#f3efe6', '#1f6b3c', '#f1c93b', '#6e3b1f'];
/** The sweater's trims: green cuffs, darker red pockets, and a white hood lining. */
export const SWEATER_CUFF = '#1f6b3c';
export const SWEATER_POCKET = '#8e1e24';
export const SWEATER_LINING = '#f3efe6';

/**
 * Camo's four shades: the garment color (0), its blend with the second
 * color (1), the second color (2) and a dark of both (3). Each later layer
 * covers the earlier ones where its blobs are, a share of the squares each.
 */
const CAMO_LAYERS = [
  { share: 0.5, cols: 5, rows: 4 },
  { share: 0.32, cols: 4, rows: 3.2 },
  { share: 0.16, cols: 3, rows: 2.6 },
];
/**
 * So Faded: one field stretched along a diagonal (squares along it per
 * noise cell, across it, and the slope), a little grain on top so the
 * edges blur, then its shades by share (darkest first).
 */
const FADED = { along: 9, across: 2.4, slope: 0.55, grain: 0.12, shares: [0.2, 0.36, 0.22, 0.13, 0.09] };

const made = new Map<string, Uint8Array>();

/** The shade (CAMO's 0 to 3, FADED_COLORS' index) of each of the garment's squares, panel after panel, row by row. */
export function printShades(garment: WearGarment, kind: PrintKind): Uint8Array {
  const key = `${garment}:${kind}`;
  let out = made.get(key);
  if (!out) {
    out = kind === 'camo' ? camo(garment) : kind === 'faded' ? faded(garment) : sweater(garment);
    made.set(key, out);
  }
  return out;
}

function camo(garment: WearGarment): Uint8Array {
  const panels = wearPanels(garment);
  const n = panels.reduce((s, p) => s + p.cols * p.rows, 0);
  const out = new Uint8Array(n);
  CAMO_LAYERS.forEach((layer, l) => {
    const values = new Float64Array(n);
    let k = 0;
    panels.forEach((p, panel) => {
      for (let r = 0; r < p.rows; r++) {
        for (let c = 0; c < p.cols; c++) values[k++] = fbm(c / layer.cols, r / layer.rows, 101 + l * 17 + panel * 5 + (garment === 'pants' ? 50 : 0));
      }
    });
    const cut = quantile(values, 1 - layer.share);
    for (let i = 0; i < n; i++) if (values[i]! >= cut) out[i] = l + 1;
  });
  return out;
}

function faded(garment: WearGarment): Uint8Array {
  const panels = wearPanels(garment);
  const n = panels.reduce((s, p) => s + p.cols * p.rows, 0);
  const values = new Float64Array(n);
  let k = 0;
  panels.forEach((p, panel) => {
    const seed = 307 + panel * 7 + (garment === 'pants' ? 60 : 0);
    for (let r = 0; r < p.rows; r++) {
      for (let c = 0; c < p.cols; c++) {
        // Along the streak (slow) and across it (fast): streaks run up to the right at `slope`.
        const along = (c + r * FADED.slope) / FADED.along;
        const across = (r - c * FADED.slope) / FADED.across;
        values[k++] = fbm(along, across, seed) + FADED.grain * (hash(c, r, seed + 3) - 0.5);
      }
    }
  });
  const out = new Uint8Array(n);
  const cuts: number[] = [];
  let share = 0;
  for (let s = 0; s < FADED.shares.length - 1; s++) cuts.push(quantile(values, (share += FADED.shares[s]!)));
  for (let i = 0; i < n; i++) {
    let shade = 0;
    while (shade < cuts.length && values[i]! >= cuts[shade]!) shade++;
    out[i] = shade;
  }
  return out;
}

/**
 * The sweater, knit row by row from the top of each panel: a zigzag band
 * between green stripes, then a row of trees (a gold star, a brown trunk)
 * with white snowflakes between, a checked band and a green hem. A
 * 12-row panel (a sleeve) gets the zigzag band and a cuff; any other panel
 * stretches the body's 16 rows over its own. A tree is centered on the
 * front (the panel's middle column).
 */
function sweater(garment: WearGarment): Uint8Array {
  const RED = 0;
  const WHITE = 1;
  const GREEN = 2;
  const GOLD = 3;
  const BROWN = 4;
  const zig = (row: number, c: number): number => {
    const m = ((c % 4) + 4) % 4;
    return (row === 0 && m === 0) || (row === 1 && m % 2 === 1) || (row === 2 && m === 2) ? WHITE : RED;
  };
  const body = (r: number, c: number): number => {
    if (r === 1) return ((c % 3) + 3) % 3 === 1 ? WHITE : RED;
    if (r === 2 || r === 6 || r === 12 || r === 15) return GREEN;
    if (r >= 3 && r <= 5) return zig(r - 3, c);
    if (r >= 7 && r <= 11) {
      const k = (((c + 4) % 18) + 18) % 18;
      const row = r - 7;
      if (k < 9) {
        // A tree, centered on k = 4.
        const d = Math.abs(k - 4);
        if (row === 0) return d === 0 ? GOLD : RED;
        if (row === 4) return d === 0 ? BROWN : RED;
        return d <= row ? GREEN : RED;
      }
      // A snowflake, centered on k = 13.
      const d = k - 13;
      const flake = [
        [-2, 0, 2],
        [-1, 0, 1],
        [-2, -1, 0, 1, 2],
        [-1, 0, 1],
        [-2, 0, 2],
      ][row]!;
      return flake.includes(d) ? WHITE : RED;
    }
    if (r === 13) return c % 2 === 0 ? WHITE : RED;
    if (r === 14) return c % 2 === 0 ? RED : WHITE;
    return RED;
  };
  const sleeve = (r: number, c: number): number => {
    if (r === 3 || r === 7 || r === 10) return GREEN;
    if (r >= 4 && r <= 6) return zig(r - 4, c);
    if (r === 8) return ((c % 3) + 3) % 3 === 1 ? WHITE : RED;
    if (r === 11) return WHITE;
    return RED;
  };
  const panels = wearPanels(garment);
  const out = new Uint8Array(panels.reduce((s, p) => s + p.cols * p.rows, 0));
  let k = 0;
  for (const p of panels) {
    for (let r = 0; r < p.rows; r++) {
      for (let col = 0; col < p.cols; col++) {
        // Columns counted from the front (the panel's middle), so the body's tree sits there.
        const c = col - Math.floor(p.cols / 2) + 18;
        out[k++] = p.rows === 12 ? sleeve(r, c) : body(Math.min(15, Math.floor((r * 16) / p.rows)), c);
      }
    }
  }
  return out;
}

/** The value a share `q` of `values` lies under. */
function quantile(values: Float64Array, q: number): number {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))]!;
}

/** Two octaves of value noise, about 0 to 1. */
function fbm(x: number, y: number, seed: number): number {
  return 0.68 * noise(x, y, seed) + 0.32 * noise(x * 2.1 + 5.3, y * 2.1 + 9.1, seed + 1);
}

/** Smoothly blended random values on a grid of whole numbers. */
function noise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** A repeatable random value in [0, 1) for a grid point. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
