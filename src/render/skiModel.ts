import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { CONFIG } from '../config.ts';
import { aspectOf, carvedArch, carvedEnd, carvedOutline, carvedRise, carvedWidths, graphicColor, halfWidthAt, riseAt, SHAPE_ACROSS, SHAPE_STATIONS, type Side, type SkiGraphic, type SkiModel, type SkiShape } from '../core/skis.ts';

// One ski of the pair from its model and graphic (core/skis.ts): the top
// sheet is a grid of faces, rows along the ski and columns across, each
// painted with the graphic's color at its middle (vertex colors, so it shows
// on Low with no textures), then the sidewalls, the base (a grid like the
// top's when the graphic paints it, else one color) and the two ends. A run
// of one color across a row is one face: the ski is flat across, so nothing
// moves. A pair graphic gives the left and right skis different halves.
// Ski space: the base on flat snow at y = 0, the tip toward -Z, the middle
// of the boot at the origin. Not indexed, like the rest of the skier.

const pc = new Vector3();
const n = new Vector3();
const color = new Color();
/** Each hex color's linear r, g, b, worked out once (Color.set parses and converts; a ski paints thousands of triangles from a few colors). */
const rgbCache = new Map<string, [number, number, number]>();

/** Pushes triangle a, b, c and its color (three times) onto pos and rgb. */
function pushTri(pos: number[], rgb: number[], a: Vector3, b: Vector3, c: Vector3, hex: string): void {
  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  let v = rgbCache.get(hex);
  if (!v) {
    if (rgbCache.size > 4096) rgbCache.clear();
    color.set(hex);
    v = [color.r, color.g, color.b];
    rgbCache.set(hex, v);
  }
  rgb.push(v[0], v[1], v[2], v[0], v[1], v[2], v[0], v[1], v[2]);
}

export function buildSkiGeometry(model: SkiModel, graphic: SkiGraphic, side: Side): BufferGeometry {
  if (graphic.shape) return buildCarvedSki(model, graphic, graphic.shape, side);
  const rows = model.rows;
  const cols = model.cols;
  const half = model.length / 2;
  const aspect = aspectOf(model);
  const pos: number[] = [];
  const rgb: number[] = [];

  // Stations along the ski, tail (i = 0) to tip (i = rows).
  const along: number[] = [];
  const hw: number[] = [];
  const base: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const a = -half + (model.length * i) / rows;
    along.push(a);
    hw.push(halfWidthAt(model, a));
    base.push(riseAt(model, a));
  }
  const z = (i: number): number => -model.mount - along[i]!;
  const x = (i: number, v: number): number => v * hw[i]!;
  const top = (i: number): number => base[i]! + model.thickness;

  /** Adds a triangle facing roughly `wx, wy, wz`, flipping its winding if needed. */
  const tri = (a: Vector3, b: Vector3, c: Vector3, hex: string, wx: number, wy: number, wz: number): void => {
    n.subVectors(b, a).cross(pc.subVectors(c, a));
    const flip = n.x * wx + n.y * wy + n.z * wz < 0;
    pushTri(pos, rgb, a, flip ? c : b, flip ? b : c, hex);
  };
  const quad = (p: number[], hex: string, wx: number, wy: number, wz: number): void => {
    const v0 = new Vector3(p[0], p[1], p[2]);
    const v1 = new Vector3(p[3], p[4], p[5]);
    const v2 = new Vector3(p[6], p[7], p[8]);
    const v3 = new Vector3(p[9], p[10], p[11]);
    tri(v0, v1, v2, hex, wx, wy, wz);
    tri(v0, v2, v3, hex, wx, wy, wz);
  };

  /** A painted sheet (the top, or the base): per row, runs of one color. Returns each row's left, right and middle colors. */
  const sheet = (height: (i: number) => number, onBase: boolean): string[][] => {
    const ends: string[][] = [];
    for (let i = 0; i < rows; i++) {
      const u = (along[i]! + along[i + 1]!) / (2 * half);
      const row: string[] = [];
      for (let j = 0; j < cols; j++) row.push(graphicColor(graphic, u, -1 + (2 * j + 1) / cols, aspect, side, onBase));
      ends.push([row[0]!, row[cols - 1]!, row[cols >> 1]!]);
      for (let j0 = 0; j0 < cols; ) {
        let j1 = j0;
        while (j1 + 1 < cols && row[j1 + 1] === row[j0]) j1++;
        const va = -1 + (2 * j0) / cols;
        const vb = -1 + (2 * (j1 + 1)) / cols;
        const [y0, y1] = [height(i), height(i + 1)];
        quad([x(i, va), y0, z(i), x(i, vb), y0, z(i), x(i + 1, vb), y1, z(i + 1), x(i + 1, va), y1, z(i + 1)], row[j0]!, 0, onBase ? -1 : 1, 0);
        j0 = j1 + 1;
      }
    }
    return ends;
  };
  const edge = sheet(top, false);
  sheet((i) => base[i]!, true);

  // Sidewalls (the graphic's, or the top sheet's edge) and the ends.
  for (let i = 0; i < rows; i++) {
    for (const [wall, k] of [
      [-1, 0],
      [1, 1],
    ] as const) {
      quad(
        [x(i, wall), top(i), z(i), x(i + 1, wall), top(i + 1), z(i + 1), x(i + 1, wall), base[i + 1]!, z(i + 1), x(i, wall), base[i]!, z(i)],
        graphic.sidewall ?? edge[i]![k]!,
        wall,
        0,
        0,
      );
    }
  }
  for (const [i, dir, cell] of [
    [0, 1, 0],
    [rows, -1, rows - 1],
  ] as const) {
    quad([x(i, -1), top(i), z(i), x(i, 1), top(i), z(i), x(i, 1), base[i]!, z(i), x(i, -1), base[i]!, z(i)], graphic.sidewall ?? edge[cell]![2]!, 0, 0, dir);
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3));
  g.computeVertexNormals();
  return g;
}

// A carved ski (milestone 39; core/skis.ts carvedOutline), its outline four
// times finer since milestone 42. The top sheet is still the painted grid,
// cut into slices along at every row boundary and at each station where an
// edge strays from the straight line between them (refine: a straight or
// gently curved edge adds none); across, the columns squeeze between the
// carved edges, the widths straight across each slice. A slice clear of
// both ends merges runs of one color. Near an end, a cell the end reaches
// is split across at the points where the end bends (each piece its
// column's color) and each piece is clipped to the ski: the rectangle cut
// by the end's straight piece, every point on its edge, so it stays convex
// and nothing folds; the crossings are worked out the same way from every
// cell that shares one, so there are no gaps. A whole cell meeting split
// ones has their extra points on its straight flat edge. The sidewalls run
// where the ends leave the edges, and the end walls through every point the
// cut cells share, each facing out of the ski whichever way it runs (a
// notch's walls face sideways or back). tools/model/skiHash.ts --carved
// checks every shape closes. Camber (milestone 42) is a relative morph
// target: each vertex's base moves by carvedArch at its place along (the
// binding held still); SkierRig turns it on off the snow. Built once per
// outfit change, never per frame.

const pa = new Vector3();
const pb = new Vector3();
const pd = new Vector3();
const pe = new Vector3();
const span: [number, number] = [0, 0];
/** An edge may bend less than this (m) between kept stations, an end less than END_BEND between kept points (the edges' depths come in steps of half a millimeter or more, so a smooth sidecut is a staircase this smooths over). */
const BEND = 0.0008;
const END_BEND = 0.0005;

/**
 * Points to add between `from` and `to` (places along a polyline sampled at
 * `count` points, `at(i)` each one's place) so that no point between two
 * kept places strays more than `tol` from the straight line between them:
 * the worst one first, then each half again. `bend(i, a, b)` is how far
 * point i strays from the line between places a and b. No point within
 * `gap` of a kept place is added.
 */
function refine(from: number, to: number, count: number, at: (i: number) => number, bend: (i: number, a: number, b: number) => number, tol: number, out: number[], gap: number): void {
  const stack = [from, to];
  while (stack.length) {
    const b = stack.pop()!;
    const a = stack.pop()!;
    let worst = -1;
    let far = tol;
    for (let i = 0; i < count; i++) {
      const x = at(i);
      // Never one within `gap` of a kept place (a sliver of a slice there is all cost and no shape).
      if (x <= a + gap || x >= b - gap) continue;
      const d = bend(i, a, b);
      if (d > far) {
        far = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      const x = at(worst);
      out.push(x);
      stack.push(a, x, x, b);
    }
  }
}

/** Sorted values without near-duplicates. */
function sortedUnique(values: number[]): number[] {
  values.sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of values) if (!out.length || v - out[out.length - 1]! > 1e-9) out.push(v);
  return out;
}

/**
 * A carved ski, its outline followed to within BEND and END_BEND; a shape so
 * busy that it passes CONFIG.carve.triangleCap is built again, followed
 * twice as loosely each time (in the end, only at the paint grid's corners,
 * as milestone 39 drew it), so no one's skis can cost a lobby much.
 */
function buildCarvedSki(model: SkiModel, graphic: SkiGraphic, shape: SkiShape, side: Side): BufferGeometry {
  for (let loose = 1; ; loose *= 2) {
    const g = buildCarvedOnce(model, graphic, shape, side, loose);
    if (g.getAttribute('position').count / 3 <= CONFIG.carve.triangleCap || loose >= 64) return g;
    g.dispose();
  }
}

function buildCarvedOnce(model: SkiModel, graphic: SkiGraphic, shape: SkiShape, side: Side, loose: number): BufferGeometry {
  const o = carvedOutline(model, shape, side);
  const rows = model.rows;
  const cols = model.cols;
  const half = model.length / 2;
  const aspect = aspectOf(model);
  const pos: number[] = [];
  const rgb: number[] = [];

  // Along: every row boundary, and each station where either edge strays from the straight line between them.
  const station = (k: number): number => -half + (model.length * k) / (SHAPE_STATIONS - 1);
  const w0: [number, number] = [0, 0];
  const w1: [number, number] = [0, 0];
  const edgeBend = (k: number, a: number, b: number): number => {
    carvedWidths(o, a, w0);
    carvedWidths(o, b, w1);
    const t = (station(k) - a) / (b - a);
    return Math.max(Math.abs(o.left[k]! - (w0[0] + (w1[0] - w0[0]) * t)), Math.abs(o.right[k]! - (w0[1] + (w1[1] - w0[1]) * t)));
  };
  const alongList: number[] = [];
  for (let i = 0; i <= rows; i++) alongList.push(-half + (model.length * i) / rows);
  for (let i = 0; i < rows; i++) refine(alongList[i]!, alongList[i + 1]!, SHAPE_STATIONS, station, edgeBend, BEND * loose, alongList, 0.001);
  const along = sortedUnique(alongList);

  // Across, near each end: every column boundary, and each point where that end strays from the straight line between them (v from -1 to 1).
  const colV: number[] = [];
  for (let j = 0; j <= cols; j++) colV.push(-1 + (2 * j) / cols);
  const pointV = (p: number): number => -1 + (2 * p) / (SHAPE_ACROSS - 1);
  const endSet = (tip: boolean): number[] => {
    const ends = tip ? o.tipEnd : o.tailEnd;
    const bend = (p: number, a: number, b: number): number => {
      const ea = carvedEnd(o, a, tip);
      const t = (pointV(p) - a) / (b - a);
      return Math.abs(ends[p]! - (ea + (carvedEnd(o, b, tip) - ea) * t));
    };
    const vs = colV.slice();
    for (let j = 0; j < cols; j++) refine(colV[j]!, colV[j + 1]!, SHAPE_ACROSS, pointV, bend, END_BEND * loose, vs, 0.01);
    return sortedUnique(vs);
  };
  const tailV = endSet(false);
  const tipV = endSet(true);
  const bothV = sortedUnique([...tailV, ...tipV]);
  let maxTail = -half;
  let minTip = half;
  for (let p = 0; p < SHAPE_ACROSS; p++) {
    maxTail = Math.max(maxTail, o.tailEnd[p]!);
    minTip = Math.min(minTip, o.tipEnd[p]!);
  }

  /** Whether the corner at (a, v) is past a cut end. */
  const stopped = (a: number, v: number): boolean => a < carvedEnd(o, v, false) || a > carvedEnd(o, v, true);
  // The widths at each place along; inside a slice they're taken as straight between its two (so a cell's sides are straight lines and a cell cut by an end can't fold over).
  const leftW = new Float64Array(along.length);
  const rightW = new Float64Array(along.length);
  for (let i = 0; i < along.length; i++) {
    carvedWidths(o, along[i]!, span);
    leftW[i] = span[0];
    rightW[i] = span[1];
  }
  /** The slice (index into along) a place along falls in. */
  const sliceOf = (a: number): number => {
    let lo = 0;
    let hi = along.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (along[mid]! <= a) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  // The last place along whose rise was worked out, and that rise (corners come in runs at one place along).
  let riseAt0 = NaN;
  let rise0 = 0;
  /** The point at `a` along (in slice s) and `v` across, inside the outline: on the top sheet or the base. */
  const corner = (out: Vector3, a: number, v: number, top: boolean, s = sliceOf(a)): Vector3 => {
    const a0 = along[s]!;
    const a1 = along[s + 1]!;
    let l: number;
    let r: number;
    if (a === a0) {
      l = leftW[s]!;
      r = rightW[s]!;
    } else if (a === a1) {
      l = leftW[s + 1]!;
      r = rightW[s + 1]!;
    } else {
      const t = (a - a0) / (a1 - a0);
      l = leftW[s]! + (leftW[s + 1]! - leftW[s]!) * t;
      r = rightW[s]! + (rightW[s + 1]! - rightW[s]!) * t;
    }
    if (a !== riseAt0) {
      riseAt0 = a;
      rise0 = carvedRise(o, a);
    }
    return out.set(-l + ((v + 1) / 2) * (l + r), rise0 + (top ? model.thickness : 0), -model.mount - a);
  };

  /** Adds a triangle facing roughly `wx, wy, wz` (its winding flipped if needed), unless it has no area. */
  const tri = (a: Vector3, b: Vector3, c: Vector3, hex: string, wx: number, wy: number, wz: number): void => {
    n.subVectors(b, a).cross(pc.subVectors(c, a));
    if (n.lengthSq() < 1e-24) return;
    const flip = n.x * wx + n.y * wy + n.z * wz < 0;
    pushTri(pos, rgb, a, flip ? c : b, flip ? b : c, hex);
  };
  /** Corners a, b, d, e in order round a convex quad (two may be the same point). */
  const quad = (a: Vector3, b: Vector3, d: Vector3, e: Vector3, hex: string, wx: number, wy: number, wz: number): void => {
    tri(a, b, d, hex, wx, wy, wz);
    tri(a, d, e, hex, wx, wy, wz);
  };
  /** One whole cell (or run) from v0 to v1 between a0 and a1. */
  const cell = (s: number, v0: number, v1: number, hex: string, top: boolean): void => {
    const a0 = along[s]!;
    const a1 = along[s + 1]!;
    quad(corner(pa, a0, v0, top, s), corner(pb, a0, v1, top, s), corner(pd, a1, v1, top, s), corner(pe, a1, v0, top, s), hex, 0, top ? 1 : -1, 0);
  };

  // Near an end, the end is taken as straight between two neighbouring places across (it is, to within END_BEND).
  /** Where the end crosses `a` between v0 and v1 (the same numbers from either cell that shares the crossing). */
  const crossAt = (a: number, v0: number, v1: number, tip: boolean): number => {
    const e0 = carvedEnd(o, v0, tip);
    const e1 = carvedEnd(o, v1, tip);
    return v0 + ((a - e0) / (e1 - e0)) * (v1 - v0);
  };
  /**
   * A cell cut by an end (in places along and across, a and v): the
   * rectangle clipped to the ski, as the points round it. Every point is on
   * the rectangle's edge, so the points round the 3D cell (worked out one by
   * one) still make a convex shape: nothing folds over.
   */
  const clipA: number[] = [];
  const clipV: number[] = [];
  const nextA: number[] = [];
  const nextV: number[] = [];
  const clip = (a0: number, a1: number, v0: number, v1: number): number => {
    clipA.length = clipV.length = 0;
    clipA.push(a0, a0, a1, a1);
    clipV.push(v0, v1, v1, v0);
    for (let ti = 0; ti < 2; ti++) {
      const tip = ti === 1;
      const e0 = carvedEnd(o, v0, tip);
      const e1 = carvedEnd(o, v1, tip);
      nextA.length = nextV.length = 0;
      const n0 = clipA.length;
      for (let i = 0; i < n0; i++) {
        const pa0 = clipA[i]!;
        const pv0 = clipV[i]!;
        const pa1 = clipA[(i + 1) % n0]!;
        const pv1 = clipV[(i + 1) % n0]!;
        const f0 = insideEnd(pa0, pv0, v0, v1, e0, e1, tip);
        const f1 = insideEnd(pa1, pv1, v0, v1, e0, e1, tip);
        if (f0 >= 0) {
          nextA.push(pa0);
          nextV.push(pv0);
        }
        if ((f0 < 0 && f1 > 0) || (f0 > 0 && f1 < 0)) {
          // The crossing, worked out the same way from both cells that share this edge.
          if (pa0 === pa1) {
            nextA.push(pa0);
            nextV.push(crossAt(pa0, v0, v1, tip));
          } else if (pv0 === pv1) {
            nextA.push(pv0 === v0 ? e0 : e1);
            nextV.push(pv0);
          } else {
            const t = f0 / (f0 - f1);
            nextA.push(pa0 + (pa1 - pa0) * t);
            nextV.push(pv0 + (pv1 - pv0) * t);
          }
        }
      }
      clipA.length = clipV.length = 0;
      for (let i = 0; i < nextA.length; i++) {
        clipA.push(nextA[i]!);
        clipV.push(nextV[i]!);
      }
    }
    return clipA.length;
  };
  const fan = (s: number, count: number, hex: string, top: boolean): void => {
    corner(pa, clipA[0]!, clipV[0]!, top, s);
    for (let i = 1; i + 1 < count; i++) tri(pa, corner(pb, clipA[i]!, clipV[i]!, top, s), corner(pd, clipA[i + 1]!, clipV[i + 1]!, top, s), hex, 0, top ? 1 : -1, 0);
  };

  // Each paint row's colors, top and base.
  const rowOf = (a: number): number => Math.min(rows - 1, Math.max(0, Math.floor(((a + half) / model.length) * rows)));
  const colors = (r: number, top: boolean): string[] => {
    const u = ((r + 0.5) / rows) * 2 - 1;
    const row: string[] = [];
    for (let j = 0; j < cols; j++) row.push(graphicColor(graphic, u, -1 + (2 * j + 1) / cols, aspect, side, !top));
    return row;
  };
  const topColors: string[][] = [];
  const baseColors: string[][] = [];
  for (let r = 0; r < rows; r++) {
    topColors.push(colors(r, true));
    baseColors.push(colors(r, false));
  }
  const setFor = (a0: number, a1: number): number[] => (a0 < maxTail && a1 > minTip ? bothV : a0 < maxTail ? tailV : tipV);

  for (const top of [true, false]) {
    for (let s = 0; s + 1 < along.length; s++) {
      const a0 = along[s]!;
      const a1 = along[s + 1]!;
      const row = (top ? topColors : baseColors)[rowOf((a0 + a1) / 2)]!;
      if (a0 >= maxTail && a1 <= minTip) {
        // Clear of both ends: flat across, so runs of one color merge.
        for (let j0 = 0; j0 < cols; ) {
          let j1 = j0;
          while (j1 + 1 < cols && row[j1 + 1] === row[j0]) j1++;
          cell(s, colV[j0]!, colV[j1 + 1]!, row[j0]!, top);
          j0 = j1 + 1;
        }
        continue;
      }
      const vs = setFor(a0, a1);
      let q = 0;
      for (let j = 0; j < cols; j++) {
        const v0 = colV[j]!;
        const v1 = colV[j + 1]!;
        while (vs[q]! < v0 - 1e-9) q++;
        let q1 = q;
        while (vs[q1 + 1] !== undefined && vs[q1 + 1]! <= v1 + 1e-9) q1++;
        let cut = false;
        for (let i = q; i <= q1 && !cut; i++) cut = stopped(a0, vs[i]!) || stopped(a1, vs[i]!);
        if (!cut) cell(s, v0, v1, row[j]!, top);
        else for (let i = q; i < q1; i++) fan(s, clip(a0, a1, vs[i]!, vs[i + 1]!), row[j]!, top);
        q = q1;
      }
    }
  }

  // Sidewalls along each edge, where the ends leave it.
  for (let s = 0; s + 1 < along.length; s++) {
    const r = rowOf((along[s]! + along[s + 1]!) / 2);
    for (const [v, wx, j] of [
      [-1, -1, 0],
      [1, 1, cols - 1],
    ] as const) {
      const a0 = Math.max(along[s]!, carvedEnd(o, v, false));
      const a1 = Math.min(along[s + 1]!, carvedEnd(o, v, true));
      if (a1 <= a0) continue;
      corner(pa, a0, v, true, s);
      corner(pb, a1, v, true, s);
      // Facing out of the ski square to the edge as it runs toward the tip (a notch's walls face along the ski).
      const dx = pb.x - pa.x;
      const dz = pb.z - pa.z;
      quad(pa, pb, corner(pd, a1, v, false, s), corner(pe, a0, v, false, s), graphic.sidewall ?? topColors[r]![j]!, -dz * wx, 0, dx * wx);
    }
  }
  // The ends: a wall along each end, through every point the cells cut by it share (where it bends, and where it crosses a slice).
  for (const tip of [false, true]) {
    const vs = tip ? tipV : tailV;
    const r = tip ? rows - 1 : 0;
    const dir = tip ? -1 : 1;
    const ptsA: number[] = [];
    const ptsV: number[] = [];
    for (let i = 0; i < vs.length; i++) {
      const v0 = vs[i]!;
      ptsA.push(carvedEnd(o, v0, tip));
      ptsV.push(v0);
      if (i + 1 === vs.length) break;
      const v1 = vs[i + 1]!;
      const e0 = carvedEnd(o, v0, tip);
      const e1 = carvedEnd(o, v1, tip);
      // Slices the end crosses between v0 and v1, in order across.
      const lo = Math.min(e0, e1);
      const hi = Math.max(e0, e1);
      const crossed: number[] = [];
      for (const a of along) if (a > lo && a < hi) crossed.push(a);
      if (e1 < e0) crossed.reverse();
      for (const a of crossed) {
        ptsA.push(a);
        ptsV.push(crossAt(a, v0, v1, tip));
      }
    }
    for (let i = 0; i + 1 < ptsA.length; i++) {
      corner(pa, ptsA[i]!, ptsV[i]!, true);
      corner(pb, ptsA[i + 1]!, ptsV[i + 1]!, true);
      const dx = pb.x - pa.x;
      const dz = pb.z - pa.z;
      // Run across from the -x edge, the end's outside is (dz, -dx) at the tip and (-dz, dx) at the tail, whichever way the piece goes (a notch's walls face sideways or back).
      quad(pa, pb, corner(pd, ptsA[i + 1]!, ptsV[i + 1]!, false), corner(pe, ptsA[i]!, ptsV[i]!, false), graphic.sidewall ?? topColors[r]![cols >> 1]!, dz * dir * -1, 0, -dx * dir * -1);
    }
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3));
  g.computeVertexNormals();
  if (o.camber !== 0) {
    // Camber: each vertex's base moves by the arch at its place along (z = -mount - along).
    const lift = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) lift[i + 1] = carvedArch(o, -pos[i + 2]! - model.mount);
    g.morphAttributes.position = [new BufferAttribute(lift, 3)];
    g.morphTargetsRelative = true;
  }
  return g;
}

/** Inside an end where positive: past the tail's end (a >= e) or short of the tip's (a <= e), e straight from e0 at v0 to e1 at v1. */
function insideEnd(a: number, v: number, v0: number, v1: number, e0: number, e1: number, tip: boolean): number {
  const e = v === v0 ? e0 : v === v1 ? e1 : e0 + ((e1 - e0) * (v - v0)) / (v1 - v0);
  return tip ? e - a : a - e;
}
