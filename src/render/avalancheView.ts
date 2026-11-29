import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { CONFIG } from '../config.ts';
import type { Heightfield } from '../maps/types.ts';
import { LANE_ACROSS, lanePoint, LOADED, RUNNING, type Avalanches } from '../sim/avalanche.ts';
import { drawnHeightAt } from './terrainMesh.ts';

// Avalanches drawn (milestone 21), beside the snow effects' chunks and
// powder cloud (render/snowFx.ts emitSlides):
// - The crack line across a slope that has slid: a dark, broken band where
//   the slab broke away (the crown), with a pale strip of the bed under it,
//   from the moment it cracks until CONFIG.avalanche.crackShow s later. One
//   mesh for every zone, rebuilt only when a zone cracks or its line runs out.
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
/** The crown's width (m) down the slope, the bed strip's under it, and how far (m) above the drawn snow both sit. */
const CROWN = 1;
const BED = 3;
const LIFT = 0.06;
/** How far (m) up or down the slope each lane's piece of the crack wanders, so it reads broken. */
const JAG = 0.6;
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

const CROWN_COLOR = new Color('#3d4c5f');
const BED_COLOR = new Color('#b9c8d8');
const SLAB_TOP = new Color('#f2f6fb');
const SLAB_FACE = new Color('#d3dde9');

export class AvalancheView {
  readonly group = new Group();
  private readonly av: Avalanches;
  private readonly hf: Heightfield;
  private readonly crackMesh: Mesh;
  private readonly crackPos: Float32Array;
  private readonly crackCol: Float32Array;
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

    // The cracks: per column across, three vertices down the slope (crown top, crown foot, bed foot).
    const crackVerts = zones * ZONE_COLS * 3;
    this.crackPos = new Float32Array(crackVerts * 3);
    this.crackCol = new Float32Array(crackVerts * 3);
    const crackGeo = new BufferGeometry();
    crackGeo.setAttribute('position', new BufferAttribute(this.crackPos, 3));
    crackGeo.setAttribute('color', new BufferAttribute(this.crackCol, 3));
    crackGeo.setIndex(strips(zones, 3));
    this.crackMesh = new Mesh(crackGeo, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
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
    frontGeo.setIndex(strips(zones, rows));
    this.frontMesh = new Mesh(frontGeo, new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide }));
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
    const pos = this.crackPos;
    const col = this.crackCol;
    const ends = this.ends;
    let any = false;
    for (let zi = 0; zi < this.av.zones.length; zi++) {
      const zone = this.av.zones[zi]!;
      if (this.drawn[zi] === 0) continue;
      any = true;
      const count = Math.min(MAX_POINTS, zone.hi - zone.lo + 1);
      for (let k = 0; k + 1 < count; k++) {
        const l = zone.lo + k;
        const jagA = (hash(zi * 97 + l + zone.releases * 13) - 0.5) * 2 * JAG;
        const jagB = (hash(zi * 97 + l + 1 + zone.releases * 13) - 0.5) * 2 * JAG;
        // The piece's ends on each row, and how many steps it takes across.
        let width = 0;
        for (let r = 0; r < 3; r++) {
          const down = r === 0 ? 0 : r === 1 ? CROWN : CROWN + BED;
          lanePoint(zone, l, zone.crack + jagA + down, this.p);
          lanePoint(zone, l + 1, zone.crack + jagB + down, this.q);
          ends[r * 4] = this.p.x;
          ends[r * 4 + 1] = this.p.z;
          ends[r * 4 + 2] = this.q.x;
          ends[r * 4 + 3] = this.q.z;
          width = Math.max(width, Math.hypot(this.q.x - this.p.x, this.q.z - this.p.z));
        }
        // Lanes split round a rib: no crack across the gap (left folded).
        if (width > CONFIG.avalanche.laneSpread) continue;
        const n = Math.max(1, Math.min(SUB, Math.ceil(width / CONFIG.avalanche.drape)));
        const base = (zi * ZONE_COLS + k * COLS) * 3;
        for (let j = 0; j < COLS; j++) {
          // Columns past the piece's own steps repeat its far end (folded to nothing).
          const t = Math.min(j, n) / n;
          for (let r = 0; r < 3; r++) {
            const x = ends[r * 4]! + (ends[r * 4 + 2]! - ends[r * 4]!) * t;
            const z = ends[r * 4 + 1]! + (ends[r * 4 + 3]! - ends[r * 4 + 1]!) * t;
            const v = (base + j * 3 + r) * 3;
            pos[v] = x;
            pos[v + 1] = drawnHeightAt(this.hf, x, z) + LIFT;
            pos[v + 2] = z;
            // The bed's foot fades toward the snow's own white.
            const c = r === 2 ? BED_COLOR : CROWN_COLOR;
            const fade = r === 2 ? 0.35 : 0;
            col[v] = c.r + (1 - c.r) * fade;
            col[v + 1] = c.g + (1 - c.g) * fade;
            col[v + 2] = c.b + (1 - c.b) * fade;
          }
        }
      }
    }
    const geo = this.crackMesh.geometry;
    (geo.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (geo.getAttribute('color') as BufferAttribute).needsUpdate = true;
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
            pos[v + 1] = drawnHeightAt(this.hf, x, z) + LIFT + FRONT_ROWS[r]![1] * grow * side * (r === 1 || r === 2 ? churn : 1);
            pos[v + 2] = z;
          }
        }
      }
    }
    (this.frontMesh.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.frontMesh.visible = running;
  }
}

/** Triangles joining each piece's COLS columns of `rows` vertices, row to row (pieces don't share vertices, so one can fold alone). */
function strips(zones: number, rows: number): number[] {
  const index: number[] = [];
  for (let z = 0; z < zones; z++) {
    for (let k = 0; k < PIECES; k++) {
      for (let i = 0; i + 1 < COLS; i++) {
        const a = ((z * PIECES + k) * COLS + i) * rows;
        const b = a + rows;
        for (let r = 0; r + 1 < rows; r++) index.push(a + r, a + r + 1, b + r, b + r, a + r + 1, b + r + 1);
      }
    }
  }
  return index;
}

/** A steady pseudo-random number in [0, 1) for an integer. */
function hash(n: number): number {
  let t = (n * 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
