import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshLambertMaterial } from 'three';
import { CONFIG } from '../config.ts';
import type { Heightfield } from '../maps/types.ts';
import { LANE_ACROSS, lanePoint, LOADED, RUNNING, type AvalancheZone, type Avalanches } from '../sim/avalanche.ts';
import { litByPools } from './lightPools.ts';
import { drawnHeightAt } from './terrainMesh.ts';

// Avalanches drawn (milestone 21), beside the snow effects' chunks and
// powder cloud (render/snowFx.ts emitSlides):
// - The crack line across a slope that has slid: the slab's broken edge
//   (the crown) standing up out of the snow as a lit wall with a cap
//   sloping back uphill, and a strip of the bed under it a little greyer
//   than the snow, from the moment it cracks until CONFIG.avalanche.crackShow
//   s later. One mesh for every zone, rebuilt only when a zone cracks or its
//   line runs out. Until 2026-12-11 the crown was a flat dark stripe painted
//   on the snow, unlit: it read as a black break in the terrain, and where
//   the snow between drape points (or far snow drawn coarser) rose over it,
//   as black dashes. The wall's foot is buried CONFIG.avalanche.crown.bury m
//   under the snow, so nothing can open under it, and it is lit (and lit by
//   the night's pools) like the snow, so it shades like snow, never black.
// - The slab's front while it runs: a churning lip of snow standing over
//   the slope along the front, tapering at its sides. Its few vertices are
//   rewritten each frame only while a slide runs (no allocation); nothing is
//   drawn otherwise.
// Both are built from pieces, one between each pair of neighbouring lanes,
// each draped on the drawn snow with a point every CONFIG.avalanche.drape m
// across (milestone 30: a straight piece 8 m or more across floated over
// gullies and sank into ridges, which read as a gap in the terrain). A piece
// past the slab's edge or wider than CONFIG.avalanche.laneSpread (lanes split
// round a rib) is folded to nothing.

/** Points across a slab at most (its half-width over the lane spacing, both ways, plus the middle). */
const MAX_POINTS = 2 * Math.round(CONFIG.avalanche.halfWidth / LANE_ACROSS) + 1;
/** Pieces across a slab at most (one between each pair of neighbouring lanes). */
const PIECES = MAX_POINTS - 1;
/** Steps across one piece at most: the widest piece drawn over the drape spacing. */
const SUB = Math.ceil(CONFIG.avalanche.laneSpread / CONFIG.avalanche.drape);
/** Columns of vertices per piece (a piece's own, not shared with the next). */
const COLS = SUB + 1;
/** Columns per zone. */
const ZONE_COLS = PIECES * COLS;
/**
 * The crack's rows of vertices down the slope, per column across: the cap's
 * back edge (on the snow uphill), the crown's top, where the crown meets
 * the snow, its buried foot, then the bed's top (at the crown) and foot.
 */
const CAP_BACK = 0;
const CROWN_TOP = 1;
const CROWN_SNOW = 2;
const CROWN_FOOT = 3;
const BED_TOP = 4;
const BED_FOOT = 5;
const CRACK_ROWS = 6;
/** Rows joined by triangles: cap, crown above the snow, crown below it, bed (the crown's foot and the bed's top aren't joined). */
const CRACK_JOINS: readonly [number, number][] = [
  [CAP_BACK, CROWN_TOP],
  [CROWN_TOP, CROWN_SNOW],
  [CROWN_SNOW, CROWN_FOOT],
  [BED_TOP, BED_FOOT],
];
/**
 * The front's rows down the slope: distance (m) from the front and height
 * over the snow as a share of the slab's depth (the tail sinks back into
 * the slope, the crest churns highest just behind the front, its face drops
 * to the snow ahead).
 */
const FRONT_ROWS: readonly [number, number][] = [
  [-16, 0.15],
  [-4, 1.7],
  [0, 1.2],
  [3, 0.05],
];

/** The crack's colors per row (lit like the snow, so the crown's face shades by the sun, never black). */
const CRACK_COLORS: readonly Color[] = [
  new Color('#f0f4f9'), // the cap's back edge, nearly the snow's own white
  new Color('#e2e9f2'), // the crown's top
  new Color('#c9d5e3'), // the crown's face where it meets the snow
  new Color('#c9d5e3'), // its buried foot (the same, should a sliver show at a grazing angle)
  new Color('#d3dde9'), // the bed under the crown
  new Color('#f5f8fc'), // the bed's foot, the snow's white
];
const SLAB_TOP = new Color('#f2f6fb');
const SLAB_FACE = new Color('#d3dde9');

export class AvalancheView {
  readonly group = new Group();
  private readonly av: Avalanches;
  private readonly hf: Heightfield;
  private readonly crackMesh: Mesh;
  private readonly crackPos: Float32Array;
  private readonly frontMesh: Mesh;
  private readonly frontPos: Float32Array;
  /** Per zone: the release whose crack is drawn (0: none). */
  private readonly drawn: Int32Array;
  private readonly p = { x: 0, z: 0 };
  private readonly q = { x: 0, z: 0 };
  /** Scratch: a piece's two lane ends, per row (x, z). */
  private readonly ends = new Float32Array(FRONT_ROWS.length * 4);
  private time = 0;

  constructor(av: Avalanches, hf: Heightfield) {
    this.av = av;
    this.hf = hf;
    this.group.matrixAutoUpdate = false;
    const zones = av.zones.length;
    this.drawn = new Int32Array(zones);

    // The cracks: per column across, CRACK_ROWS vertices down the slope; lit and flat shaded like the snow.
    const crackVerts = zones * ZONE_COLS * CRACK_ROWS;
    this.crackPos = new Float32Array(crackVerts * 3);
    const crackCol = new Float32Array(crackVerts * 3);
    for (let v = 0; v < crackVerts; v++) CRACK_COLORS[v % CRACK_ROWS]!.toArray(crackCol, v * 3);
    const crackGeo = new BufferGeometry();
    crackGeo.setAttribute('position', new BufferAttribute(this.crackPos, 3));
    crackGeo.setAttribute('color', new BufferAttribute(crackCol, 3));
    crackGeo.setIndex(strips(zones, CRACK_ROWS, CRACK_JOINS));
    this.crackMesh = new Mesh(
      crackGeo,
      litByPools(new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })),
    );
    this.crackMesh.frustumCulled = false;
    this.crackMesh.matrixAutoUpdate = false;
    this.crackMesh.visible = false;

    // The fronts: per column across, a vertex per FRONT_ROWS row; lit and flat shaded like the snow.
    const rows = FRONT_ROWS.length;
    const frontVerts = zones * ZONE_COLS * rows;
    this.frontPos = new Float32Array(frontVerts * 3);
    const frontCol = new Float32Array(frontVerts * 3);
    for (let v = 0; v < frontVerts; v++) {
      const c = v % rows === rows - 1 || v % rows === rows - 2 ? SLAB_FACE : SLAB_TOP;
      frontCol[v * 3] = c.r;
      frontCol[v * 3 + 1] = c.g;
      frontCol[v * 3 + 2] = c.b;
    }
    const frontGeo = new BufferGeometry();
    frontGeo.setAttribute('position', new BufferAttribute(this.frontPos, 3));
    frontGeo.setAttribute('color', new BufferAttribute(frontCol, 3));
    frontGeo.setIndex(strips(zones, rows, consecutive(rows)));
    this.frontMesh = new Mesh(frontGeo, litByPools(new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide })));
    this.frontMesh.frustumCulled = false;
    this.frontMesh.matrixAutoUpdate = false;
    this.frontMesh.visible = false;
    this.group.add(this.crackMesh, this.frontMesh);
  }

  /** Each frame: redraws the cracks if any zone cracked (or its line ran out), and moves the running fronts. */
  update(frameTime: number): void {
    this.time += frameTime;
    const show = CONFIG.avalanche.crackShow;
    let changed = false;
    let running = false;
    for (let i = 0; i < this.av.zones.length; i++) {
      const z = this.av.zones[i]!;
      const want = z.phase !== LOADED && z.age < show ? z.releases : 0;
      if (want !== this.drawn[i]) {
        this.drawn[i] = want;
        changed = true;
      }
      if (z.phase === RUNNING) running = true;
    }
    if (changed) this.drawCracks();
    if (running || this.frontMesh.visible) this.drawFronts(running);
  }

  private drawCracks(): void {
    this.crackPos.fill(0);
    let any = false;
    for (let zi = 0; zi < this.av.zones.length; zi++) {
      if (this.drawn[zi] === 0) continue;
      any = true;
      fillCrack(this.av.zones[zi]!, zi, this.hf, this.crackPos, zi * ZONE_COLS * CRACK_ROWS);
    }
    const geo = this.crackMesh.geometry;
    (geo.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.crackMesh.visible = any;
  }

  private drawFronts(running: boolean): void {
    const pos = this.frontPos;
    const ends = this.ends;
    const rows = FRONT_ROWS.length;
    const t = this.time;
    for (let zi = 0; zi < this.av.zones.length; zi++) {
      const zone = this.av.zones[zi]!;
      const zoneBase = zi * ZONE_COLS * rows;
      // Folded away first: every vertex of this zone at one point (nothing drawn).
      pos.fill(0, zoneBase * 3, (zoneBase + ZONE_COLS * rows) * 3);
      if (zone.phase !== RUNNING) continue;
      const count = Math.min(MAX_POINTS, zone.hi - zone.lo + 1);
      // It stands up as it gets going.
      const grow = Math.min(1, zone.frontSpeed / 10) * zone.depth;
      for (let k = 0; k + 1 < count; k++) {
        const l = zone.lo + k;
        let width = 0;
        for (let r = 0; r < rows; r++) {
          const d = Math.max(zone.crack, zone.front + FRONT_ROWS[r]![0]);
          lanePoint(zone, l, d, this.p);
          lanePoint(zone, l + 1, d, this.q);
          ends[r * 4] = this.p.x;
          ends[r * 4 + 1] = this.p.z;
          ends[r * 4 + 2] = this.q.x;
          ends[r * 4 + 3] = this.q.z;
          width = Math.max(width, Math.hypot(this.q.x - this.p.x, this.q.z - this.p.z));
        }
        if (width > CONFIG.avalanche.laneSpread) continue;
        const n = Math.max(1, Math.min(SUB, Math.ceil(width / CONFIG.avalanche.drape)));
        // Each lane's churn, blended across the piece.
        const churnA = 0.75 + 0.25 * Math.sin(t * 6 + l * 1.7) + 0.15 * Math.sin(t * 11 + l * 0.6);
        const churnB = 0.75 + 0.25 * Math.sin(t * 6 + (l + 1) * 1.7) + 0.15 * Math.sin(t * 11 + (l + 1) * 0.6);
        const base = zoneBase + k * COLS * rows;
        for (let j = 0; j < COLS; j++) {
          const f = Math.min(j, n) / n;
          // Tapering to the snow at the slab's sides.
          const across = k + f;
          const edge = count > 1 ? Math.min(across, count - 1 - across) : 0;
          const side = Math.min(1, 0.25 + edge * 0.35);
          const churn = churnA + (churnB - churnA) * f;
          for (let r = 0; r < rows; r++) {
            const x = ends[r * 4]! + (ends[r * 4 + 2]! - ends[r * 4]!) * f;
            const z = ends[r * 4 + 1]! + (ends[r * 4 + 3]! - ends[r * 4 + 1]!) * f;
            const v = (base + j * rows + r) * 3;
            pos[v] = x;
            pos[v + 1] = drawnHeightAt(this.hf, x, z) + CONFIG.avalanche.crown.lift + FRONT_ROWS[r]![1] * grow * side * (r === 1 || r === 2 ? churn : 1);
            pos[v + 2] = z;
          }
        }
      }
    }
    (this.frontMesh.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.frontMesh.visible = running;
  }
}

/** Vertices per zone in the crack mesh's position array (3 floats each), and the rows per column. */
export const CRACK_ZONE_VERTS = ZONE_COLS * CRACK_ROWS;
export { CRACK_ROWS, CROWN_TOP, CROWN_SNOW, CROWN_FOOT, COLS as CRACK_COLS, PIECES as CRACK_PIECES };

const fillP = { x: 0, z: 0 };
const fillQ = { x: 0, z: 0 };
/** Scratch: a piece's two lane ends (x, z) per crack row. */
const fillEnds = new Float32Array(CRACK_ROWS * 4);

/**
 * Writes zone `zone`'s crack (zone index `zi`, for its jag) into `pos` from
 * vertex `at`: per piece between neighbouring lanes, COLS columns of
 * CRACK_ROWS vertices, each draped on the drawn snow (see the rows above).
 * Pieces past the slab's edge or wider than laneSpread are left as they are
 * (the caller zeroes them: folded to nothing). Exported for the geometry
 * check (tools/sim/crackDrape.ts).
 */
export function fillCrack(zone: AvalancheZone, zi: number, hf: Heightfield, pos: Float32Array, at: number): void {
  const C = CONFIG.avalanche.crown;
  const height = Math.min(C.maxHeight, C.height * zone.depth);
  const ends = fillEnds;
  const count = Math.min(MAX_POINTS, zone.hi - zone.lo + 1);
  for (let k = 0; k + 1 < count; k++) {
    const l = zone.lo + k;
    const jagA = (hash(zi * 97 + l + zone.releases * 13) - 0.5) * 2 * C.jag;
    const jagB = (hash(zi * 97 + l + 1 + zone.releases * 13) - 0.5) * 2 * C.jag;
    // The piece's ends on each row, and how many steps it takes across.
    let width = 0;
    for (let r = 0; r < CRACK_ROWS; r++) {
      const down = r === CAP_BACK ? -C.back : r === BED_FOOT ? C.bed : 0;
      lanePoint(zone, l, zone.crack + jagA + down, fillP);
      lanePoint(zone, l + 1, zone.crack + jagB + down, fillQ);
      ends[r * 4] = fillP.x;
      ends[r * 4 + 1] = fillP.z;
      ends[r * 4 + 2] = fillQ.x;
      ends[r * 4 + 3] = fillQ.z;
      width = Math.max(width, Math.hypot(fillQ.x - fillP.x, fillQ.z - fillP.z));
    }
    // Lanes split round a rib: no crack across the gap (left folded).
    if (width > CONFIG.avalanche.laneSpread) continue;
    const n = Math.max(1, Math.min(SUB, Math.ceil(width / CONFIG.avalanche.drape)));
    const base = at + k * COLS * CRACK_ROWS;
    for (let j = 0; j < COLS; j++) {
      // Columns past the piece's own steps repeat its far end (folded to nothing).
      const t = Math.min(j, n) / n;
      // The crown's line (all its rows share it): its top stands over the
      // highest snow halfway to the columns either side and its foot under
      // the lowest, so a fold in the snow between columns can't rise over
      // the top or open under the foot.
      const cx = ends[CROWN_SNOW * 4]!;
      const cz = ends[CROWN_SNOW * 4 + 1]!;
      const ex = ends[CROWN_SNOW * 4 + 2]! - cx;
      const ez = ends[CROWN_SNOW * 4 + 3]! - cz;
      const tLo = Math.max(0, Math.min(j, n) - 0.5) / n;
      const tHi = Math.min(n, Math.min(j, n) + 0.5) / n;
      const midLo = drawnHeightAt(hf, cx + ex * tLo, cz + ez * tLo);
      const midHi = drawnHeightAt(hf, cx + ex * tHi, cz + ez * tHi);
      for (let r = 0; r < CRACK_ROWS; r++) {
        const x = ends[r * 4]! + (ends[r * 4 + 2]! - ends[r * 4]!) * t;
        const z = ends[r * 4 + 1]! + (ends[r * 4 + 3]! - ends[r * 4 + 1]!) * t;
        const snow = drawnHeightAt(hf, x, z);
        const v = (base + j * CRACK_ROWS + r) * 3;
        pos[v] = x;
        pos[v + 1] =
          r === CROWN_TOP ? Math.max(snow, midLo, midHi) + height : r === CROWN_SNOW ? snow : r === CROWN_FOOT ? Math.min(snow, midLo, midHi) - C.bury : snow + C.lift;
        pos[v + 2] = z;
      }
    }
  }
}

/**
 * Triangles joining each piece's COLS columns of `rows` vertices, between
 * the row pairs in `joins` (pieces don't share vertices, so one can fold
 * alone).
 */
function strips(zones: number, rows: number, joins: readonly (readonly [number, number])[]): number[] {
  const index: number[] = [];
  for (let z = 0; z < zones; z++) {
    for (let k = 0; k < PIECES; k++) {
      for (let i = 0; i + 1 < COLS; i++) {
        const a = ((z * PIECES + k) * COLS + i) * rows;
        const b = a + rows;
        for (const [r, s] of joins) index.push(a + r, a + s, b + r, b + r, a + s, b + s);
      }
    }
  }
  return index;
}

/** Every row joined to the next. */
function consecutive(rows: number): [number, number][] {
  return Array.from({ length: rows - 1 }, (_, r) => [r, r + 1] as [number, number]);
}

/** A steady pseudo-random number in [0, 1) for an integer. */
function hash(n: number): number {
  let t = (n * 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
