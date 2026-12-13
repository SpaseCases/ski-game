import { Color, Vector3 } from 'three';
import { scatterSelfLit } from '../render/decor.ts';
import type { MeshKit } from '../render/meshKit.ts';
import { setPineDress } from '../render/models.ts';

// Every pine on the mountain dressed for Christmas (seasonal, see
// christmas.ts; Case's ask, 2026-12-13: "make every tree Christmas"): eight
// bulbs on the needles and a gold star on top. They're drawn into the pine's
// own model (render/models.ts setPineDress), so the trees' instanced meshes
// draw them in the same draw calls as ever: no mesh, material or draw call
// of their own, culled with the trees. The bulbs glow by themselves at night
// with no real light (render/decor.ts scatterSelfLit: a vertex color over
// 1.2 marks a self-lit face, drawn in a quarter of it). About 40 triangles a
// pine on top of its 77; the far stand-ins (Medium and High's distant
// forests) get only a 4-triangle glint at the top.

/** Marks a color self-lit: four times it (render/decor.ts draws a quarter of it, glowing). */
function lit(hex: string): Color {
  return new Color(hex).multiplyScalar(4);
}

const BULBS: readonly Color[] = [lit('#ff3b30'), lit('#ffc93a'), lit('#48a6ff'), lit('#fff0c8'), lit('#ff6fcf'), lit('#3fd36b')];
const STAR = lit('#ffd84a');

/**
 * The pine's tiers as render/models.ts `pine()` draws them: a cone from
 * `y` up `h` (both × the pine's height scale), `r` wide at its foot, with
 * 7 corners. Each bulb: its tier, which corner, and how far up the cone.
 */
const TIERS: readonly { y: number; h: number; r: number }[] = [
  { y: 0.7, h: 2.6, r: 1.7 },
  { y: 2.0, h: 2.4, r: 1.25 },
  { y: 3.3, h: 2.1, r: 0.85 },
];
const SIDES = 7;
/** A bulb's size (m): its foot's radius. */
const BULB = 0.22;
const BULB_SPOTS: readonly { tier: number; corner: number; up: number }[] = [
  { tier: 0, corner: 0, up: 0.14 },
  { tier: 0, corner: 2, up: 0.14 },
  { tier: 0, corner: 4, up: 0.14 },
  { tier: 0, corner: 6, up: 0.2 },
  { tier: 1, corner: 1, up: 0.17 },
  { tier: 1, corner: 3, up: 0.17 },
  { tier: 1, corner: 5, up: 0.17 },
  { tier: 2, corner: 3, up: 0.22 },
];
/** The snowy cap's top (× the height scale), and the far stand-in's top. */
const PINE_TOP = 5.6;
const FAR_TOP = 5.8;

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const out = new Vector3();

/** A bulb: a three-sided pyramid standing out from the cone at `at` along `normal` (its back, against the needles, is never seen). */
function bulb(k: MeshKit, at: Vector3, normal: Vector3, color: Color): void {
  const across = new Vector3(-normal.z, 0, normal.x).normalize();
  const up = new Vector3().crossVectors(normal, across).normalize();
  const base: Vector3[] = [0, 1, 2].map((i) => {
    const t = (i / 3) * Math.PI * 2;
    return new Vector3()
      .copy(at)
      .addScaledVector(normal, -0.04)
      .addScaledVector(across, Math.cos(t) * BULB)
      .addScaledVector(up, Math.sin(t) * BULB);
  });
  const tip = new Vector3().copy(at).addScaledVector(normal, BULB * 1.3);
  for (let i = 0; i < 3; i++) {
    const p = base[i]!;
    const q = base[(i + 1) % 3]!;
    out.copy(p).add(q).add(tip).multiplyScalar(1 / 3).sub(at);
    k.tri(k.p(p.x, p.y, p.z), k.p(q.x, q.y, q.z), k.p(tip.x, tip.y, tip.z), color, out);
  }
}

/** A flat five-pointed star `r` across at height `y`, both faces (8 triangles each). */
function star(k: MeshKit, y: number, r: number): void {
  const point = (i: number, v: Vector3): Vector3 => {
    const t = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const d = i % 2 === 0 ? r : r * 0.42;
    return v.set(Math.cos(t) * d, y + Math.sin(t) * d, 0);
  };
  for (const face of [1, -1]) {
    out.set(0, 0, face);
    // The five points, then the middle pentagon as a fan.
    for (let i = 0; i < 10; i += 2) {
      point((i + 9) % 10, a);
      point(i, b);
      point(i + 1, c);
      k.tri(k.p(a.x, a.y, a.z), k.p(b.x, b.y, b.z), k.p(c.x, c.y, c.z), STAR, out);
    }
    point(1, a);
    for (let i = 3; i < 9; i += 2) {
      point(i, b);
      point(i + 2, c);
      k.tri(k.p(a.x, a.y, a.z), k.p(b.x, b.y, b.z), k.p(c.x, c.y, c.z), STAR, out);
    }
  }
}

/** A glint: a small four-sided spike, seen from anywhere (the far stand-in's star). */
function glint(k: MeshKit, y: number, s: number): void {
  const top = new Vector3(0, y + s * 1.6, 0);
  const ring = [0, 1, 2].map((i) => {
    const t = (i / 3) * Math.PI * 2;
    return new Vector3(Math.cos(t) * s, y, Math.sin(t) * s);
  });
  const foot = new Vector3(0, y - s, 0);
  const mid = new Vector3(0, y, 0);
  for (let i = 0; i < 3; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % 3]!;
    out.copy(p).add(q).multiplyScalar(0.5).sub(mid);
    k.tri(k.p(p.x, p.y, p.z), k.p(q.x, q.y, q.z), k.p(top.x, top.y, top.z), STAR, out);
  }
  out.set(0, -1, 0);
  k.tri(k.p(ring[0]!.x, ring[0]!.y, ring[0]!.z), k.p(ring[1]!.x, ring[1]!.y, ring[1]!.z), k.p(foot.x, foot.y, foot.z), STAR, out);
}

function dressPine(k: MeshKit, s: number, far: boolean): void {
  if (far) {
    glint(k, FAR_TOP + 0.15, 0.35);
    return;
  }
  BULB_SPOTS.forEach((spot, n) => {
    const t = TIERS[spot.tier]!;
    const h = t.h * s;
    const angle = (spot.corner / SIDES) * Math.PI * 2;
    const r = t.r * (1 - spot.up);
    const at = new Vector3(Math.cos(angle) * r, (t.y + t.h * spot.up) * s, Math.sin(angle) * r);
    // The cone's outward normal at that corner.
    const normal = new Vector3(Math.cos(angle) * h, t.r, Math.sin(angle) * h).normalize();
    bulb(k, at, normal, BULBS[n % BULBS.length]!);
  });
  star(k, PINE_TOP * s + 0.3, 0.36);
}

/** Dresses every pine for the season; call once at startup, before the first map is built (and only while the season is on). */
export function decorateTrees(): void {
  setPineDress(dressPine);
  scatterSelfLit();
}
