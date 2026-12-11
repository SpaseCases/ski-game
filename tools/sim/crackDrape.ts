// Avalanche crack geometry check (2026-12-11, the black breaks after a
// slide): releases every zone of a map at many spots and builds the crack
// exactly as render/avalancheView.ts draws it (`fillCrack`), then walks the
// crown's edges between columns in small steps against the drawn snow:
//   - the crown's top edge must stand over the snow everywhere (else the
//     line breaks where the snow rises over it),
//   - its foot must stay under the snow everywhere (else a gap opens under
//     the wall, showing what's behind),
// on the snow as drawn near the camera (every sample), and, for a report
// only, as far snow is drawn with distant detail on (every 2nd and 4th
// sample, render/terrainMesh.ts createChunk). For comparison it measures
// the old crown, a flat stripe 0.06 m over the snow: how much of its length
// the snow covered (the black dashes).
//   node tools/sim/crackDrape.ts [map.json] [--spots n]

import { CONFIG } from '../../src/config.ts';
import type { Heightfield } from '../../src/maps/types.ts';
import { CRACK_COLS, CRACK_PIECES, CRACK_ROWS, CRACK_ZONE_VERTS, CROWN_FOOT, CROWN_SNOW, CROWN_TOP, fillCrack } from '../../src/render/avalancheView.ts';
import { drawnHeightAt, shapeHeightAt } from '../../src/render/terrainMesh.ts';
import { releaseZone } from '../../src/sim/avalanche.ts';
import { loadMap } from './harness.ts';

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? 'src/maps/freeride.json';
const spots = Number(option('--spots') ?? 24);
const sim = loadMap(file);
const hf = sim.course.hf;
const av = sim.course.avalanches;
if (!av) {
  console.log(`${file}: no avalanche zones`);
  process.exit(0);
}

/** Drawn height of a sample, as terrainMesh's drawnSample. */
function sample(col: number, row: number): number {
  const i = row * hf.cols + col;
  return (hf.heights[i] ?? 0) + (hf.detail?.[i] ?? 0);
}

/** The drawn snow at (x, z) when its chunk uses every `step`-th sample (createChunk's triangles; chunks start on multiples of 24, so of every step). */
function coarseAt(h: Heightfield, x: number, z: number, step: number): number {
  if (step === 1) return drawnHeightAt(h, x, z);
  const gx = Math.min(Math.max((x - h.originX) / h.cellSize, 0), h.cols - 1);
  const gz = Math.min(Math.max((z - h.originZ) / h.cellSize, 0), h.rows - 1);
  const ca = Math.min(Math.floor(gx / step) * step, h.cols - 2);
  const ra = Math.min(Math.floor(gz / step) * step, h.rows - 2);
  const cb = Math.min(ca + step, h.cols - 1);
  const rb = Math.min(ra + step, h.rows - 1);
  const fx = (gx - ca) / (cb - ca);
  const fz = (gz - ra) / (rb - ra);
  const h00 = sample(ca, ra);
  const h10 = sample(cb, ra);
  const h01 = sample(ca, rb);
  const h11 = sample(cb, rb);
  let y: number;
  if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) y = fx >= fz ? h00 + fx * (h10 - h00) + fz * (h11 - h10) : h00 + fz * (h01 - h00) + fx * (h11 - h01);
  else y = fx + fz <= 1 ? h00 + fx * (h10 - h00) + fz * (h01 - h00) : h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
  // Shapes (jumps and the like) are drawn by their own meshes at full detail.
  return y + shapeHeightAt(h, x, z);
}

const pos = new Float32Array(CRACK_ZONE_VERTS * 3);
const STEPS = 12;
const lift = CONFIG.avalanche.crown.lift;
let problems = 0;
const totals = [1, 2, 4].map(() => ({ length: 0, topUnder: 0, footOver: 0, oldUnder: 0, minTop: Infinity, maxFoot: -Infinity }));

for (let zi = 0; zi < av.zones.length; zi++) {
  const zone = av.zones[zi]!;
  // Spots spread over the zone's painted cells.
  const cells: number[] = [];
  for (let i = 0; i < zone.cellLane.length; i++) if (zone.cellLane[i]! >= 0) cells.push(i);
  const every = Math.max(1, Math.floor(cells.length / spots));
  const stats = [1, 2, 4].map(() => ({ length: 0, topUnder: 0, footOver: 0, oldUnder: 0, minTop: Infinity, maxFoot: -Infinity }));
  for (let s = 0; s < cells.length; s += every) {
    releaseZone(zone, cells[s]!);
    pos.fill(0);
    fillCrack(zone, zi, hf, pos, 0);
    for (let k = 0; k < CRACK_PIECES; k++) {
      for (let j = 0; j + 1 < CRACK_COLS; j++) {
        const a = (k * CRACK_COLS + j) * CRACK_ROWS;
        const b = a + CRACK_ROWS;
        const ax = pos[(a + CROWN_SNOW) * 3]!;
        const az = pos[(a + CROWN_SNOW) * 3 + 2]!;
        const bx = pos[(b + CROWN_SNOW) * 3]!;
        const bz = pos[(b + CROWN_SNOW) * 3 + 2]!;
        const len = Math.hypot(bx - ax, bz - az);
        // Folded columns (past a piece's own steps, or a piece not drawn) have no length.
        if (len < 1e-4) continue;
        const aTop = pos[(a + CROWN_TOP) * 3 + 1]!;
        const bTop = pos[(b + CROWN_TOP) * 3 + 1]!;
        const aFoot = pos[(a + CROWN_FOOT) * 3 + 1]!;
        const bFoot = pos[(b + CROWN_FOOT) * 3 + 1]!;
        const aSnow = pos[(a + CROWN_SNOW) * 3 + 1]!;
        const bSnow = pos[(b + CROWN_SNOW) * 3 + 1]!;
        for (let i = 0; i < STEPS; i++) {
          const t = (i + 0.5) / STEPS;
          const x = ax + (bx - ax) * t;
          const z = az + (bz - az) * t;
          const top = aTop + (bTop - aTop) * t;
          const foot = aFoot + (bFoot - aFoot) * t;
          const stripe = aSnow + (bSnow - aSnow) * t + lift;
          [1, 2, 4].forEach((step, si) => {
            const snow = coarseAt(hf, x, z, step);
            const st = stats[si]!;
            st.length += len / STEPS;
            if (top <= snow) st.topUnder += len / STEPS;
            if (foot >= snow) st.footOver += len / STEPS;
            if (stripe <= snow) st.oldUnder += len / STEPS;
            st.minTop = Math.min(st.minTop, top - snow);
            st.maxFoot = Math.max(st.maxFoot, foot - snow);
          });
        }
      }
    }
  }
  const near = stats[0]!;
  const bad = near.topUnder > 0 || near.footOver > 0;
  if (bad) problems++;
  const pct = (v: number, of: number): string => `${((100 * v) / Math.max(1e-9, of)).toFixed(1)}%`;
  console.log(
    `${zone.name.padEnd(26)} crown ${near.length.toFixed(0).padStart(6)} m: top under snow ${pct(near.topUnder, near.length).padStart(6)}, foot over snow ${pct(near.footOver, near.length).padStart(6)}, lowest top ${near.minTop.toFixed(2)} m, highest foot ${near.maxFoot.toFixed(2)} m | old stripe covered ${pct(near.oldUnder, near.length).padStart(6)}` +
      ` | far (2nd, 4th sample): top under ${pct(stats[1]!.topUnder, stats[1]!.length)}, ${pct(stats[2]!.topUnder, stats[2]!.length)}; foot over ${pct(stats[1]!.footOver, stats[1]!.length)}, ${pct(stats[2]!.footOver, stats[2]!.length)}; old covered ${pct(stats[1]!.oldUnder, stats[1]!.length)}, ${pct(stats[2]!.oldUnder, stats[2]!.length)}${bad ? '  PROBLEM' : ''}`,
  );
  stats.forEach((st, si) => {
    const t = totals[si]!;
    t.length += st.length;
    t.topUnder += st.topUnder;
    t.footOver += st.footOver;
    t.oldUnder += st.oldUnder;
    t.minTop = Math.min(t.minTop, st.minTop);
    t.maxFoot = Math.max(t.maxFoot, st.maxFoot);
  });
}
const pct = (v: number, of: number): string => `${((100 * v) / Math.max(1e-9, of)).toFixed(2)}%`;
for (const [si, step] of [1, 2, 4].entries()) {
  const t = totals[si]!;
  console.log(
    `every ${step === 1 ? 'sample' : step === 2 ? '2nd sample' : '4th sample'}: ${t.length.toFixed(0)} m of crown, top under snow ${pct(t.topUnder, t.length)}, foot over snow ${pct(t.footOver, t.length)}, lowest top ${t.minTop.toFixed(2)} m, highest foot ${t.maxFoot.toFixed(2)} m; old stripe covered ${pct(t.oldUnder, t.length)}`,
  );
}
console.log(`${problems} problem${problems === 1 ? '' : 's'} (near snow only)`);
process.exit(problems > 0 ? 1 : 0);
