import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { aspectOf, carvedEnd, carvedOutline, carvedRise, carvedWidths, graphicColor, halfWidthAt, riseAt, type Side, type SkiGraphic, type SkiModel, type SkiShape } from '../core/skis.ts';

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
    for (const p of flip ? [a, c, b] : [a, b, c]) pos.push(p.x, p.y, p.z);
    color.set(hex);
    for (let k = 0; k < 3; k++) rgb.push(color.r, color.g, color.b);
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

// A carved ski (milestone 39; core/skis.ts carvedOutline). The same grid of
// painted cells, but each corner of the grid moves: across, the columns
// squeeze between the carved edges at that point; along, a corner past the
// cut end at its column's boundary stops on the end. So the cells past a
// cut end fold flat (zero area, dropped), the ones it crosses fan out from
// the end, and every column's last cells close exactly on the straight end
// piece between two boundaries: no gaps, no T-junctions, since neighbours
// share every corner. A row whose corners all stand where the grid puts
// them is flat across, so it still merges runs of one color; a row with a
// stopped corner draws each cell (a merged face would skip the corners its
// neighbours bend at). The sidewalls and the end walls run along the same
// corners. Built once per outfit change, never per frame.

const pa = new Vector3();
const pb = new Vector3();
const pd = new Vector3();
const pe = new Vector3();
const span: [number, number] = [0, 0];

function buildCarvedSki(model: SkiModel, graphic: SkiGraphic, shape: SkiShape, side: Side): BufferGeometry {
  const o = carvedOutline(model, shape, side);
  const rows = model.rows;
  const cols = model.cols;
  const half = model.length / 2;
  const aspect = aspectOf(model);
  const pos: number[] = [];
  const rgb: number[] = [];

  const tipE: number[] = [];
  const tailE: number[] = [];
  for (let j = 0; j <= cols; j++) {
    const v = -1 + (2 * j) / cols;
    tipE.push(carvedEnd(o, v, true));
    tailE.push(carvedEnd(o, v, false));
  }
  const minTip = Math.min(...tipE);
  const maxTail = Math.max(...tailE);

  // Every corner: (rows + 1) x (cols + 1), x, z, its base's height.
  const n1 = cols + 1;
  const cx = new Float64Array((rows + 1) * n1);
  const cz = new Float64Array((rows + 1) * n1);
  const cy = new Float64Array((rows + 1) * n1);
  const along: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const a0 = -half + (model.length * i) / rows;
    along.push(a0);
    for (let j = 0; j <= cols; j++) {
      const a = Math.min(tipE[j]!, Math.max(tailE[j]!, a0));
      carvedWidths(o, a, span);
      const k = i * n1 + j;
      cx[k] = -span[0] + (j / cols) * (span[0] + span[1]);
      cz[k] = -model.mount - a;
      cy[k] = carvedRise(o, a);
    }
  }
  const at = (out: Vector3, i: number, j: number, top: boolean): Vector3 => {
    const k = i * n1 + j;
    return out.set(cx[k]!, cy[k]! + (top ? model.thickness : 0), cz[k]!);
  };

  /** Adds a triangle facing roughly `wx, wy, wz` (its winding flipped if needed), unless it has no area. */
  const tri = (a: Vector3, b: Vector3, c: Vector3, hex: string, wx: number, wy: number, wz: number): void => {
    n.subVectors(b, a).cross(pc.subVectors(c, a));
    if (n.lengthSq() < 1e-14) return;
    const flip = n.x * wx + n.y * wy + n.z * wz < 0;
    for (const p of flip ? [a, c, b] : [a, b, c]) pos.push(p.x, p.y, p.z);
    color.set(hex);
    for (let k = 0; k < 3; k++) rgb.push(color.r, color.g, color.b);
  };
  /** Corners a, b, d, e in order round a convex quad (two may be the same point). */
  const quad = (a: Vector3, b: Vector3, d: Vector3, e: Vector3, hex: string, wx: number, wy: number, wz: number): void => {
    tri(a, b, d, hex, wx, wy, wz);
    tri(a, d, e, hex, wx, wy, wz);
  };

  const sheet = (top: boolean): string[][] => {
    const ends: string[][] = [];
    const wy = top ? 1 : -1;
    for (let i = 0; i < rows; i++) {
      const u = (along[i]! + along[i + 1]!) / (2 * half);
      const row: string[] = [];
      for (let j = 0; j < cols; j++) row.push(graphicColor(graphic, u, -1 + (2 * j + 1) / cols, aspect, side, !top));
      ends.push([row[0]!, row[cols - 1]!, row[cols >> 1]!]);
      const straight = along[i]! >= maxTail && along[i + 1]! <= minTip;
      for (let j0 = 0; j0 < cols; ) {
        let j1 = j0;
        if (straight) while (j1 + 1 < cols && row[j1 + 1] === row[j0]) j1++;
        quad(at(pa, i, j0, top), at(pb, i, j1 + 1, top), at(pd, i + 1, j1 + 1, top), at(pe, i + 1, j0, top), row[j0]!, 0, wy, 0);
        j0 = j1 + 1;
      }
    }
    return ends;
  };
  const edge = sheet(true);
  sheet(false);

  // Sidewalls along the edge corners (none where a cut end has stopped them).
  for (let i = 0; i < rows; i++) {
    for (const [j, wx, k] of [
      [0, -1, 0],
      [cols, 1, 1],
    ] as const) {
      quad(at(pa, i, j, true), at(pb, i + 1, j, true), at(pd, i + 1, j, false), at(pe, i, j, false), graphic.sidewall ?? edge[i]![k]!, wx, 0, 0);
    }
  }
  // The ends: a wall on each straight piece between two boundaries' corners, facing out of the ski.
  for (const [i, dir, cell] of [
    [0, 1, 0],
    [rows, -1, rows - 1],
  ] as const) {
    for (let j = 0; j < cols; j++) {
      at(pa, i, j, true);
      at(pb, i, j + 1, true);
      const dx = pb.x - pa.x;
      const dz = pb.z - pa.z;
      // The normal of the piece across, (dz, -dx) or its opposite, whichever points along `dir` (+z at the tail, -z at the tip).
      const flip = -dx * dir < 0 ? -1 : 1;
      quad(pa, pb, at(pd, i, j + 1, false), at(pe, i, j, false), graphic.sidewall ?? edge[cell]![2]!, dz * flip, 0, -dx * flip);
    }
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3));
  g.computeVertexNormals();
  return g;
}
