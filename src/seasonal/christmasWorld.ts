import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { CONFIG } from '../config.ts';
import type { Preset } from '../core/settings.ts';
import type { BuiltMap } from '../maps/build.ts';
import type { ScatterItem } from '../maps/decor.ts';
import { drawnHeightAt } from '../render/terrainMesh.ts';

// Christmas lights on the mountain (seasonal, see christmas.ts): a string of
// bulbs round the three tiers of a share of the pines and a gold star on
// top. Bulbs are unlit colors (MeshBasicMaterial, fogged like everything
// else), so they glow at night with no real light, no shadow and no change
// to the light pools. Built once per map beside the scenery, as instanced
// meshes in big square tiles that Three.js culls by the view (whose far
// plane is the fog), so a tile out of sight costs nothing.
//
// Only pines drawn on every preset carry lights (solid ones, or ranked
// under Low's density, as thinDecor keeps them), so when Auto changes the
// preset mid-ride no string of lights is left hanging where a tree was.
// Low: fewer trees, and one steady mesh per tile. Medium and High: half the
// bulbs twinkle against the other half (two meshes per tile).

/** Side (m) of a tile of lit trees: big, since they're few and small. */
const TILE = 320;
/** Per preset: the share of eligible pines that get lights, and the most in one tile (the dense forests of Freeride). */
const SHARE: Record<Preset, { share: number; cap: number }> = {
  low: { share: 0.16, cap: 80 },
  medium: { share: 0.28, cap: 220 },
  high: { share: 0.36, cap: 360 },
};
/** As far as render/decor.ts sinks a tree into the snow (its SINK). */
const SINK = 0.15;

const RED = new Color('#ff3b30');
const GOLD = new Color('#ffc93a');
const BLUE = new Color('#48a6ff');
const WARM = new Color('#fff0c8');
const PINK = new Color('#ff6fcf');
const BULBS: readonly Color[] = [RED, GOLD, BLUE, WARM, PINK];
const STAR = new Color('#ffd84a');

/** Steady (Low) or the first half of the bulbs and the star (twinkling slowly). */
const lightsA = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
/** The other half of the bulbs, twinkling against the first. */
const lightsB = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });

/**
 * The pine's tiers, as render/models.ts draws them (`pine()`): base height,
 * height and radius of each cone (heights scale with a tall pine, radii
 * don't); which of its 7 edges (the prism's corners, so bulbs sit on the
 * needles) carry a bulb; and how far up the cone they hang.
 */
const TIERS: readonly { y: number; h: number; r: number; edges: readonly number[]; up: number }[] = [
  { y: 0.7, h: 2.6, r: 1.7, edges: [0, 2, 4, 6], up: 0.14 },
  { y: 2.0, h: 2.4, r: 1.25, edges: [1, 3, 5], up: 0.16 },
  { y: 3.3, h: 2.1, r: 0.85, edges: [2, 5], up: 0.2 },
];
/** The pine's snowy cap ends here (× the tall pine's scale); the star stands just over it. */
const PINE_TOP = 5.6;
const PINE_SIDES = 7;
const BULB = 0.13;

/** Positions and colors for one geometry, grown as parts are added. */
class Parts {
  readonly pos: number[] = [];
  readonly col: number[] = [];

  /** A bulb: an octahedron of half-size `s` at (x, y, z). */
  bulb(x: number, y: number, z: number, s: number, c: Color): void {
    const p: [number, number, number][] = [
      [x + s, y, z],
      [x, y, z + s],
      [x - s, y, z],
      [x, y, z - s],
    ];
    const top: [number, number, number] = [x, y + s * 1.2, z];
    const bottom: [number, number, number] = [x, y - s * 1.2, z];
    for (let i = 0; i < 4; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % 4]!;
      this.tri(a, b, top, c);
      this.tri(b, a, bottom, c);
    }
  }

  /** A five-pointed star of outer radius `r`, flat in the plane turned `turn` radians about the vertical. */
  star(y: number, r: number, turn: number, c: Color): void {
    const ca = Math.cos(turn);
    const sa = Math.sin(turn);
    const pt = (i: number): [number, number, number] => {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const d = i % 2 === 0 ? r : r * 0.42;
      const u = Math.cos(a) * d;
      return [u * ca, y + Math.sin(a) * d, u * sa];
    };
    const mid: [number, number, number] = [0, y, 0];
    for (let i = 0; i < 10; i++) this.tri(mid, pt(i), pt((i + 1) % 10), c);
  }

  private tri(a: readonly number[], b: readonly number[], c: readonly number[], color: Color): void {
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.col.push(color.r, color.g, color.b);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    return g;
  }
}

/**
 * One pine's lights, for the short pine (the tall one's heights are 1.25 ×:
 * its trees get that much more height in their instance's scale, so one
 * mesh draws both). `half`: 0 the A half and the star, 1 the B half, -1 everything.
 */
function treeLights(half: -1 | 0 | 1): BufferGeometry {
  const k = new Parts();
  let n = 0;
  for (const t of TIERS) {
    const y = t.y + t.h * t.up;
    const r = t.r * (1 - t.up) + BULB * 0.5;
    for (const e of t.edges) {
      const which = n % 2;
      const color = BULBS[n % BULBS.length]!;
      n++;
      if (half !== -1 && which !== half) continue;
      const a = (e / PINE_SIDES) * Math.PI * 2;
      k.bulb(Math.cos(a) * r, y, Math.sin(a) * r, BULB, color);
    }
  }
  if (half !== 1) {
    const y = PINE_TOP + 0.28;
    k.star(y, 0.34, 0, STAR);
    k.star(y, 0.34, Math.PI / 2, STAR);
  }
  return k.geometry();
}

/** A small fixed hash of a spot, 0 ≤ h < 1: which pines get lights, the same every visit. */
function hash(x: number, z: number): number {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** The pines that get lights, sorted into tiles (key → trees). */
function pickTrees(built: BuiltMap, preset: Preset): Map<number, ScatterItem[]> {
  const { share, cap } = SHARE[preset];
  const lowest = CONFIG.quality.decorDensity.low;
  const tiles = new Map<number, { t: ScatterItem; h: number }[]>();
  for (const t of built.decor.scatter) {
    if (t.kind !== 'pine' || !(t.solid || t.rank <= lowest)) continue;
    const h = hash(t.x, t.z);
    if (h >= share) continue;
    const key = (Math.floor(t.x / TILE) + 4096) * 8192 + (Math.floor(t.z / TILE) + 4096);
    const list = tiles.get(key);
    if (list) list.push({ t, h });
    else tiles.set(key, [{ t, h }]);
  }
  const out = new Map<number, ScatterItem[]>();
  for (const [key, list] of tiles) {
    if (list.length > cap) list.sort((a, b) => a.h - b.h).length = cap;
    out.set(
      key,
      list.map((e) => e.t),
    );
  }
  return out;
}

/** The tall pine's heights against the short one's (render/models.ts `pine(true)`). */
const TALL = 1.25;

/** One instanced mesh of `geometry` on every tree in `trees`, posed as render/decor.ts poses the tree (render/decor.ts picks the tall pine by tint, from 0.5 up). */
function lightsMesh(geometry: BufferGeometry, material: MeshBasicMaterial, trees: readonly ScatterItem[], built: BuiltMap): InstancedMesh {
  const m = new Matrix4();
  const q = new Quaternion();
  const pos = new Vector3();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);
  const mesh = new InstancedMesh(geometry, material, trees.length);
  trees.forEach((t, i) => {
    pos.set(t.x, drawnHeightAt(built.hf, t.x, t.z) - SINK * t.scale, t.z);
    q.setFromAxisAngle(up, t.yaw);
    scale.set(t.scale, t.tint >= 0.5 ? t.scale * TALL : t.scale, t.scale);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** Brightness of each half over time (s): the A half breathes gently, the B half twinkles deeper and out of step. */
function twinkleA(): void {
  const t = performance.now() * 0.001;
  lightsA.color.setScalar(0.82 + 0.18 * Math.cos(t * 1.7));
}
function twinkleB(): void {
  const t = performance.now() * 0.001;
  lightsB.color.setScalar(0.62 + 0.38 * Math.cos(t * 2.3 + 2));
}

/**
 * The lit trees for a map, as one group to add to its WorldView's group
 * (so it's freed with the map). Null when the map has no pines to light.
 */
export function christmasLights(built: BuiltMap, preset: Preset): Group | null {
  const tiles = pickTrees(built, preset);
  if (tiles.size === 0) return null;
  const group = new Group();
  group.matrixAutoUpdate = false;
  // Low: one steady mesh per tile and kind of pine. Medium, High: two, twinkling against each other.
  const steady = preset === 'low';
  lightsA.color.setScalar(1);
  lightsB.color.setScalar(1);
  const kinds = steady
    ? [{ geo: treeLights(-1), mat: lightsA, tick: null }]
    : [
        { geo: treeLights(0), mat: lightsA, tick: twinkleA },
        { geo: treeLights(1), mat: lightsB, tick: twinkleB },
      ];
  for (const trees of tiles.values()) {
    for (const kind of kinds) {
      const mesh = lightsMesh(kind.geo, kind.mat, trees, built);
      if (kind.tick) mesh.onBeforeRender = kind.tick;
      group.add(mesh);
    }
  }
  return group;
}
