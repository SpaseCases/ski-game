// A fingerprint of every ski and board model and flat drawing, to show a
// change leaves them alone (milestone 39: carving must not move an uncarved
// ski by a single float). For each ski and board type: every stock graphic,
// a custom slot painted from each (copyStock), and one slot of seeded random
// cells, each side; one hash line per model (positions and colors of
// buildSkiGeometry) and one per flat drawing (drawSki's pixels, top and base).
// Save the output before and diff it after. From the repo root:
//   node tools/model/skiHash.ts [--carved]
// With --carved it also prints carved shapes' triangle counts.

import { createHash } from 'node:crypto';
import { BOARD_TYPES } from '../../src/core/boards.ts';
import { boardGear, copyStock, customFace, customGraphic, gearType, presetShape, setCustomShape, SHAPE_PRESETS, startShape, type Gear, type ShapePreset } from '../../src/core/customSkis.ts';
import { drawSki, SHAPE_ACROSS, SHAPE_STATIONS, SKI_TYPES, type Side, type SkiGraphic } from '../../src/core/skis.ts';
import { buildSkiGeometry } from '../../src/render/skiModel.ts';

function modelHash(gear: Gear, g: SkiGraphic, side: Side): string {
  const geo = buildSkiGeometry(gearType(gear).model, g, side);
  const h = createHash('sha1');
  for (const name of ['position', 'color'] as const) {
    const a = geo.getAttribute(name).array as Float32Array;
    h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  }
  const tris = geo.getAttribute('position').count / 3;
  geo.dispose();
  return `${h.digest('hex').slice(0, 16)} ${tris} tris`;
}

function flatHash(gear: Gear, g: SkiGraphic, side: Side): string {
  const h = createHash('sha1');
  for (const base of [false, true]) {
    drawSki(gearType(gear), g, side, base, 200, 20, (x, y, hex) => h.update(`${x},${y},${hex};`));
  }
  return h.digest('hex').slice(0, 16);
}

/** A tiny seeded random (mulberry32). */
function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gears: { gear: Gear; name: string; graphics: readonly SkiGraphic[]; sides: readonly Side[] }[] = [
  ...SKI_TYPES.map((t) => ({ gear: t.id as Gear, name: `ski ${t.id}`, graphics: t.graphics, sides: [-1, 1] as const })),
  ...BOARD_TYPES.map((t) => ({ gear: boardGear(t.id), name: `board ${t.id}`, graphics: t.graphics, sides: [1] as const })),
];

for (const { gear, name, graphics, sides } of gears) {
  const line = (label: string, g: SkiGraphic): void => {
    for (const side of sides) console.log(`${name} ${label} side ${side}: model ${modelHash(gear, g, side)}, flat ${flatHash(gear, g, side)}`);
  };
  for (const g of graphics) line(g.id, g);
  for (const g of graphics) {
    copyStock(gear, 0, g);
    line(`slot from ${g.id}`, customGraphic(gear, 0)!);
  }
  const rand = rng(39);
  for (const face of ['top', 'base'] as const) {
    const art = customFace(gear, 1, face);
    for (let i = 0; i < art.cells.length; i++) art.cells[i] = Math.floor(rand() * 32);
  }
  line('slot random', customGraphic(gear, 1)!);
}

// Carved shapes (--carved): triangles per ski, and whether the model is
// closed: every edge shared by exactly two triangles running opposite ways
// (an edge used once is a gap or a T-junction; one used twice the same way,
// a face turned inside out). Also the stock outline as a carved plank.
if (process.argv.includes('--carved')) {
  type Preset = ShapePreset | 'stock';
  for (const type of SKI_TYPES) {
    const gear = type.id as Gear;
    copyStock(gear, 2, type.graphics[0]!);
    const g = customGraphic(gear, 2)!;
    const plain = buildSkiGeometry(type.model, g, -1);
    const before = plain.getAttribute('position').count / 3;
    plain.dispose();
    const parts: string[] = [];
    // Milestone 42: two busy shapes at the finer resolution, a notch every few stations on both edges and ends cut every which way (the triangle cap's case).
    const busy = (kind: 'notchy' | 'busy') => {
      const s = startShape(gear, 'plank');
      s.symmetric = false;
      for (let k = 0; k < SHAPE_STATIONS; k++) {
        s.inside[k] = kind === 'notchy' ? (k % 8 < 4 ? 0 : 12) : (k * 7919) % 41;
        s.outside[k] = kind === 'notchy' ? ((k + 4) % 8 < 4 ? 0 : 18) : (k * 104729) % 41;
      }
      for (let p = 0; p < SHAPE_ACROSS; p++) {
        s.tipCut[p] = kind === 'notchy' ? (p % 4 < 2 ? 0 : 20) : (p * 37) % 250;
        s.tailCut[p] = kind === 'notchy' ? (p % 4 < 2 ? 20 : 0) : (p * 53) % 250;
      }
      return s;
    };
    for (const name of [...SHAPE_PRESETS, 'stock', 'notchy', 'busy'] as (Preset | 'notchy' | 'busy')[]) {
      setCustomShape(gear, 2, name === 'stock' ? startShape(gear, 'stock') : name === 'notchy' || name === 'busy' ? busy(name) : presetShape(gear, name));
      for (const side of [-1, 1] as const) {
        const geo = buildSkiGeometry(type.model, g, side);
        const p = geo.getAttribute('position');
        // Corners by position; each triangle edge split at every corner lying on it (a run of one color merged across a row meets its neighbours' corners there: a T on a straight line, no gap).
        const ids = new Map<string, number>();
        const pts: number[][] = [];
        const id = (i: number): number => {
          const k = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
          let n = ids.get(k);
          if (n === undefined) {
            ids.set(k, (n = pts.length));
            pts.push([p.getX(i), p.getY(i), p.getZ(i)]);
          }
          return n;
        };
        const tri: number[] = [];
        for (let i = 0; i < p.count; i++) tri.push(id(i));
        const edges = new Map<string, number>();
        for (let t = 0; t < tri.length; t += 3) {
          for (let e = 0; e < 3; e++) {
            const a = tri[t + e]!;
            const b = tri[t + ((e + 1) % 3)]!;
            const [A, B] = [pts[a]!, pts[b]!];
            const d = [B[0]! - A[0]!, B[1]! - A[1]!, B[2]! - A[2]!];
            const len2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
            const on: [number, number][] = [[0, a]];
            pts.forEach((P, k) => {
              if (k === a || k === b) return;
              const w = [P[0]! - A[0]!, P[1]! - A[1]!, P[2]! - A[2]!];
              const s = (w[0]! * d[0]! + w[1]! * d[1]! + w[2]! * d[2]!) / len2;
              if (s <= 1e-6 || s >= 1 - 1e-6) return;
              const off = (w[0]! - s * d[0]!) ** 2 + (w[1]! - s * d[1]!) ** 2 + (w[2]! - s * d[2]!) ** 2;
              if (off < 1e-12) on.push([s, k]);
            });
            on.push([1, b]);
            on.sort((x, y) => x[0] - y[0]);
            for (let k = 0; k + 1 < on.length; k++) {
              const key = `${on[k]![1]}>${on[k + 1]![1]}`;
              edges.set(key, (edges.get(key) ?? 0) + 1);
            }
          }
        }
        let open = 0;
        let flipped = 0;
        for (const [k, count] of edges) {
          const [a, b] = k.split('>');
          const back = edges.get(`${b}>${a}`) ?? 0;
          if (count > 1) flipped++;
          if (back === 0) open++;
        }
        if (side === -1) parts.push(`${name} ${p.count / 3}`);
        if (open || flipped) parts.push(`(${name} side ${side}: ${open} open edges, ${flipped} doubled)`);
        geo.dispose();
      }
    }
    setCustomShape(gear, 2, null);
    console.log(`carved ${type.id}: uncarved slot ${before} tris; ${parts.join(', ')}`);
  }
}
