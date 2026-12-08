// Dev only (milestone 39): close-ups of carved skis, for checking the
// carved model by eye. In a dev build's console:
//   const c = await import('/tools/dev/carveShot.ts'); c.shot('park')
// draws a grid over the page: a row per shape (plank, deep sidecut,
// asymmetric, swallowtail with a big tip rocker, or `shapes`), a column per
// view (the tip and the tail from above, the tip from the side, the tail
// from below), both skis of the pair painted with Custom 1's graphic (or the
// type's first). c.hide() takes it away. Never imported by the game.

import { AmbientLight, DirectionalLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { customGraphic, presetShape, startShape, type ShapePreset } from '../../src/core/customSkis.ts';
import { skiType, type SkiId, type SkiShape } from '../../src/core/skis.ts';
import { buildSkiGeometry } from '../../src/render/skiModel.ts';

export interface View {
  pos: [number, number, number];
  at: [number, number, number];
  up?: [number, number, number];
  fov?: number;
}

/** The ski's tip and tail from above (tip up the screen), the tip from the side, the tail from below. */
export function views(ski: SkiId): View[] {
  const half = skiType(ski).model.length / 2;
  return [
    { pos: [0, 0.75, -half + 0.28], at: [0, 0, -half + 0.28], up: [0, 0, -1], fov: 32 },
    { pos: [0, 0.75, half - 0.26], at: [0, 0, half - 0.26], up: [0, 0, -1], fov: 32 },
    { pos: [0.6, 0.3, -half - 0.35], at: [0, 0.05, -half + 0.2], fov: 35 },
    { pos: [0.35, -0.45, half + 0.42], at: [0, 0, half - 0.13], fov: 35 },
  ];
}

let renderer: WebGLRenderer | null = null;

export function shot(ski: SkiId, shapes: (ShapePreset | 'stock' | SkiShape)[] = ['plank', 'sidecut', 'asymmetric', 'swallowtail'], cams: View[] = views(ski)): void {
  const W = window.innerWidth;
  const H = window.innerHeight;
  let canvas = document.getElementById('carve-shot') as HTMLCanvasElement | null;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'carve-shot';
    canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
    document.body.appendChild(canvas);
  }
  canvas.style.display = 'block';
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  renderer ??= new WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(W, H, false);
  renderer.setClearColor(0xdfe6ee);
  renderer.setScissorTest(true);
  const m = skiType(ski).model;
  const paint = customGraphic(ski, 0) ?? skiType(ski).graphics[0]!;
  shapes.forEach((s, row) => {
    const shape = typeof s !== 'string' ? s : s === 'plank' || s === 'stock' ? startShape(ski, s) : presetShape(ski, s);
    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 1.2));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(0.5, 1, 0.3);
    const under = new DirectionalLight(0xffffff, 0.7);
    under.position.set(-0.4, -1, -0.2);
    scene.add(sun, under);
    const mat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    for (const side of [-1, 1] as const) {
      const mesh = new Mesh(buildSkiGeometry(m, { ...paint, shape }, side), mat);
      mesh.position.x = side * 0.085;
      scene.add(mesh);
    }
    cams.forEach((v, col) => {
      const cw = W / cams.length;
      const ch = H / shapes.length;
      const x = col * cw;
      const y = H - (row + 1) * ch;
      renderer!.setViewport(x, y, cw, ch);
      renderer!.setScissor(x, y, cw, ch);
      const cam = new PerspectiveCamera(v.fov ?? 35, cw / ch, 0.01, 20);
      cam.position.set(...v.pos);
      if (v.up) cam.up.set(...v.up);
      cam.lookAt(...v.at);
      renderer!.render(scene, cam);
    });
  });
}

export function hide(): void {
  const canvas = document.getElementById('carve-shot');
  if (canvas) canvas.style.display = 'none';
}
