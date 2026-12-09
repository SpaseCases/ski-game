import { CONFIG } from '../config.ts';
import { customId, customShape, customSidewall, customPalette, gearType, setCustomShape, startShape, type Gear } from '../core/customSkis.ts';
import {
  CAMBER_FLAT,
  carvedArch,
  carvedEnd,
  carvedOutline,
  carvedRise,
  carvedWidths,
  clampShape,
  CUT_UNIT,
  cutLimit,
  plankHalf,
  rockerRange,
  sideLimit,
  skiGraphic,
  SHAPE_ACROSS,
  SHAPE_STATIONS,
  SHAPE_STEPS,
  type CarvedOutline,
  type SkiId,
  type SkiModel,
  type SkiShape,
} from '../core/skis.ts';
import { keycap } from './keyNames.ts';
import { paintSkis } from './skiThumb.ts';

// The ski editor's Shape tab (milestone 40): a custom ski slot's carved
// shape (core/skis.ts SkiShape, milestone 39) drawn large, the left ski seen
// from above (its outside edge on top, the tip on the right) with its side
// view under it. Dragging near an edge or an end carves it like a knife: the
// outline goes in to wherever the pointer is (only inward with Carve, only
// back out with Put back), the brush blending the cut into the stations
// either side; it stops at the limits, drawn as a faint dashed line. The
// keyboard (and the pad's d-pad) runs a cursor round the outline: left and
// right move it, down carves a step deeper, up puts a step back. Rockers are
// four sliders. The shape is the same on both skis, the right one mirrored.
// The view is stretched across (the ski is long and thin) so a few
// millimeters show. Left unobfuscated (tools/vite/obfuscate.js): it redraws
// on every pointer move of a stroke.
//
// Milestone 42 added two tools beside the knife and a zoom: Pixels takes
// off (or puts back) one square of a grid at a time (the squares are the
// gaps between stations along and points across), from the outside in, so
// the outline stays one piece; Round corner lays a quarter circle over a
// corner, its radius from how far the pointer is dragged from the corner.
// View zooms onto the tip or the tail (the side view gives way to it), and
// a camber slider arches the ski (or dips it, reversed) under the binding.

export interface ShapeHost {
  /** Keep the slot as it is now, for Undo. */
  remember(): void;
  /** The shape changed: redraw the paint grid's strip, and rebuild the 3D skis when the stroke ends. */
  changed(): void;
  /** A stroke ended: save the slot and rebuild the 3D skis. */
  save(): void;
}

type Region = 'top' | 'bottom' | 'tip' | 'tail';
/** Edge brush: stations either side of the one under the pointer; end brush: points either side. */
const EDGE_BRUSH = [2, 10, 28] as const;
const END_BRUSH = [1, 4, 8] as const;
const BRUSH_NAMES = ['S', 'M', 'L'] as const;
/** One key press carves this deep: hundredths of the plank's half width on an edge, millimeters on an end (Shift: 4 times). */
const EDGE_STEP = 2;
const END_STEP = 5;
const JUMP = 4;
/** The top view's height for the ski (CSS px), and the side view's canvas height. */
const TOP_SKI = 92;
const TOP_PAD = 10;
const SIDE_H = 58;
/** A keyboard (or pad) carve saves this long after the last step (a held key carves many). */
const KEY_SAVE_MS = 450;
/** A start or reset that would throw away carving asks for a second press within this long. */
const CONFIRM_MS = 3000;
const LEFT = [-1] as const;
/** The cursor's loop round the outline: the top edge tail to tip, the tip top to bottom, the bottom edge tip to tail, the tail bottom to top. */
const LOOP = 2 * SHAPE_STATIONS + 2 * SHAPE_ACROSS;
type Tool = 'knife' | 'pixels' | 'corner';
type Zoom = 'whole' | 'tip' | 'tail';
type RockerKey = 'tipLength' | 'tipHeight' | 'tailLength' | 'tailHeight';
const TOOLS: readonly Tool[] = ['knife', 'pixels', 'corner'];
const ZOOMS: readonly Zoom[] = ['whole', 'tip', 'tail'];
/** Zoomed onto an end: this much of the ski shows (m), drawn this tall (CSS px), under a strip that shows where on the ski the view is. */
const ZOOM_SPAN = 0.36;
const ZOOM_MARGIN = 0.015;
const ZOOM_SKI = 168;
const ZOOM_STRIP = 16;
/** Pixels: the squares are the gaps between stations along and between points across. */
const CELLS_ALONG = SHAPE_STATIONS - 1;
const CELLS_ACROSS = SHAPE_ACROSS - 1;
/** Round corner by keys: the radius grows (or shrinks) this much a press (m; Shift 4 times), and never past the ski's whole width. */
const CORNER_STEP = 0.0025;

/** A copy of a shape (for Undo). */
export function cloneShape(s: SkiShape): SkiShape {
  return { ...s, inside: s.inside.slice(), outside: s.outside.slice(), tipCut: s.tipCut.slice(), tailCut: s.tailCut.slice() };
}

interface Slider {
  input: HTMLInputElement;
  value: HTMLElement;
}

export class ShapeTab {
  readonly el: HTMLElement;
  /** The top view: focusable, the keyboard's cursor runs round it. */
  readonly top: HTMLCanvasElement;
  private readonly side: HTMLCanvasElement;
  private readonly off = document.createElement('canvas');
  private readonly host: ShapeHost;
  private readonly status: HTMLElement;
  private readonly brushButtons: HTMLButtonElement[] = [];
  private readonly carveButton: HTMLButtonElement;
  private readonly backButton: HTMLButtonElement;
  private readonly symButton: HTMLButtonElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly plankButton: HTMLButtonElement;
  private readonly stockButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly sliders: Record<RockerKey, Slider>;
  private readonly camber: Slider;
  private readonly sideLabel: HTMLElement;
  private readonly toolButtons = new Map<Tool, HTMLButtonElement>();
  private readonly zoomButtons = new Map<Zoom, HTMLButtonElement>();
  private readonly undoCount: () => number;
  private readonly stepBack: () => void;

  private gear: Gear = 'park';
  private slot = 0;
  private model: SkiModel = gearType('park').model;
  private brush = 1;
  private putBack = false;
  private tool: Tool = 'knife';
  private zoom: Zoom = 'whole';
  /** The tool of the stroke under way (the pointer held down), else null. */
  private stroke: Tool | null = null;
  private lastX = 0;
  private lastY = 0;
  /** Round corner: the corner being rounded, the shape before (the circle is laid over it, so a radius can shrink back), and the radius (m). */
  private corner: { tip: boolean; top: boolean } | null = null;
  private cornerFrom: SkiShape | null = null;
  private cornerRadius = 0;
  /** The view's scales (CSS px a meter along and across) and where the plank sits. */
  private xs = 1;
  private ys = 1;
  private x0 = 0;
  private mid = 0;
  private dragging: Region | null = null;
  private lastAt = 0;
  private lastDepth = 0;
  private hover: Region | null = null;
  private hoverX = 0;
  private hoverY = 0;
  /** The keyboard cursor's place on the outline (LOOP). */
  private cursor = 80;
  private keyTimer = 0;
  private sliding = false;
  private armed: HTMLButtonElement | null = null;
  private armTimer = 0;
  private drawQueued = false;
  private shown = false;

  constructor(host: ShapeHost, undo: { count: () => number; back: () => void }) {
    this.host = host;
    this.undoCount = undo.count;
    this.stepBack = undo.back;
    this.el = document.createElement('div');
    this.el.className = 'shape-pane';

    const views = document.createElement('div');
    views.className = 'editor-bench shape-bench';
    this.top = document.createElement('canvas');
    this.top.className = 'shape-top';
    this.top.tabIndex = 0;
    this.top.setAttribute('role', 'application');
    this.top.setAttribute('aria-roledescription', 'ski outline');
    this.top.setAttribute('aria-label', 'The ski from above, its outside edge on top: drag an edge or an end to carve it. Left and right move along the outline, down carves, up puts back.');
    this.side = document.createElement('canvas');
    this.side.className = 'shape-side';
    this.side.setAttribute('role', 'img');
    this.side.setAttribute('aria-label', 'The ski from the side: its rockers');
    const ruler = document.createElement('div');
    ruler.className = 'editor-ruler shape-ruler';
    this.status = document.createElement('span');
    this.status.className = 'editor-status';
    ruler.append(span('Tail'), this.status, span('Tip'));
    this.sideLabel = edgeLabel('From the side');
    views.append(edgeLabel('Outside edge'), this.top, edgeLabel('Inside edge'), ruler, this.sideLabel, this.side);
    this.listenPointer();
    this.top.addEventListener('focus', () => this.queueDraw());
    this.top.addEventListener('blur', () => {
      this.endDrag();
      this.flushKeys();
      this.queueDraw();
    });

    // Start, brush, tool, symmetric, undo, reset.
    const tools = document.createElement('div');
    tools.className = 'shape-tools';
    const start = group('Start from');
    this.plankButton = tool('Plank', '', () => this.start('plank'));
    this.plankButton.title = 'Straight sides at the ski’s widest, square ends';
    this.stockButton = tool('This ski', '', () => this.start('stock'));
    this.stockButton.title = 'This ski type’s own outline and rockers';
    start.append(this.plankButton, this.stockButton);
    const tools3 = group('Tool');
    const toolInfo: [Tool, string, string, string][] = [
      ['knife', 'Knife', 'K', 'Drag along an edge or an end: long tapers and sidecuts'],
      ['pixels', 'Pixels', 'P', 'Takes off (or puts back) one square at a time, from the outside in: notches and fine details (zoom in with View)'],
      ['corner', 'Round corner', 'R', 'Press near a corner and drag away from it: the farther, the rounder'],
    ];
    for (const [t, name, key, title] of toolInfo) {
      const b = tool(name, key, () => this.setTool(t));
      b.title = title;
      tools3.appendChild(b);
      this.toolButtons.set(t, b);
    }
    const view = group('View');
    for (const z of ZOOMS) {
      const b = tool(z === 'whole' ? 'Whole' : z === 'tip' ? 'Tip' : 'Tail', z === 'whole' ? 'V' : '', () => this.setZoom(z));
      b.title = z === 'whole' ? 'The whole ski (V: whole, tip, tail)' : `Zoomed onto the ${z}`;
      view.appendChild(b);
      this.zoomButtons.set(z, b);
    }
    const brushes = group('Knife size');
    BRUSH_NAMES.forEach((name, i) => {
      const b = tool(name, String(i + 1), () => this.setBrush(i));
      b.setAttribute('aria-label', `Brush ${['small', 'medium', 'large'][i]}`);
      brushes.appendChild(b);
      this.brushButtons.push(b);
    });
    const knife = group('Dragging');
    this.carveButton = tool('Carve', 'C', () => this.setPutBack(false));
    this.carveButton.title = 'Dragging takes wood off (only inward)';
    this.backButton = tool('Put back', 'X', () => this.setPutBack(!this.putBack));
    this.backButton.title = 'Dragging puts wood back (never past the plank); Shift + drag does too';
    knife.append(this.carveButton, this.backButton);
    this.symButton = tool('Symmetric', 'S', () => this.setSymmetric());
    this.symButton.title = 'Both edges alike, each end mirrored (off: the inside and outside edges carved apart)';
    this.undoButton = tool('Undo', 'Z', () => this.stepBack());
    this.resetButton = tool('Reset shape', '', () => this.reset());
    this.resetButton.title = 'Back to this ski’s own shape, uncarved';
    tools.append(start, tools3, view, brushes, knife, this.symButton, this.undoButton, this.resetButton);

    // The rockers: tip and tail, each a length and a height.
    const rockers = document.createElement('div');
    rockers.className = 'shape-rockers';
    const slider = (name: string, key: RockerKey | 'camber'): Slider => {
      const row = document.createElement('label');
      row.className = 'shape-slider';
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = String(SHAPE_STEPS);
      input.step = '1';
      const value = document.createElement('span');
      value.className = 'shape-value';
      row.append(span(name), input, value);
      input.addEventListener('input', () => this.slide(key, Number(input.value)));
      input.addEventListener('change', () => this.endSlide());
      rockers.appendChild(row);
      return { input, value };
    };
    rockers.append(group('Tip rocker'));
    const tipLength = slider('Length', 'tipLength');
    const tipHeight = slider('Height', 'tipHeight');
    rockers.append(group('Tail rocker'));
    const tailLength = slider('Length', 'tailLength');
    const tailHeight = slider('Height', 'tailHeight');
    this.sliders = { tipLength, tipHeight, tailLength, tailHeight };
    // Camber (milestone 42): left of the middle a dip under the foot (reverse camber), right of it an arch.
    rockers.append(group('Camber'));
    this.camber = slider('Arch', 'camber');
    this.camber.input.max = String(2 * CAMBER_FLAT);
    this.camber.input.title = 'Middle: flat. Right: an arch under the binding (camber). Left: a dip (reverse camber). Pressed flat on the snow, it shows in the air.';

    const lower = document.createElement('div');
    lower.className = 'shape-lower';
    lower.append(tools, rockers);
    this.el.append(views, lower);
  }

  /** Points the tab at a ski's custom slot. */
  open(gear: Gear, slot: number): void {
    this.flushKeys();
    this.gear = gear;
    this.slot = slot;
    this.model = gearType(gear).model;
    this.dragging = null;
    this.stroke = null;
    this.corner = null;
    this.cornerFrom = null;
    this.hover = null;
    this.cursor = 80;
    this.zoom = 'whole';
    this.disarm();
  }

  show(on: boolean): void {
    this.shown = on;
    if (!on) {
      this.endDrag();
      this.flushKeys();
      this.disarm();
      return;
    }
    this.layout();
    this.sync();
  }

  /** Saves a keyboard carve still waiting (the editor closing, Undo, another tab). */
  flushKeys(): void {
    if (!this.keyTimer) return;
    clearTimeout(this.keyTimer);
    this.keyTimer = 0;
    this.host.save();
  }

  /** The keys while the Shape tab shows (true if used). */
  onKey(e: KeyboardEvent): boolean {
    const onView = document.activeElement === this.top;
    if (onView) {
      const big = e.shiftKey ? JUMP : 1;
      switch (e.key) {
        case 'ArrowLeft':
        case 'ArrowRight':
          this.moveCursor(e.key === 'ArrowRight' ? big : -big);
          return true;
        case 'ArrowDown':
          this.keyCarve(big);
          return true;
        case 'ArrowUp':
          this.keyCarve(-big);
          return true;
        case 'Enter':
        case ' ':
          this.keyCarve(this.putBack ? -big : big);
          return true;
      }
    }
    if (e.altKey || e.metaKey || e.ctrlKey) return false;
    const key = e.key.toLowerCase();
    switch (key) {
      case '[':
      case ']':
        this.setBrush(Math.max(0, Math.min(BRUSH_NAMES.length - 1, this.brush + (key === ']' ? 1 : -1))));
        return true;
    }
    if (e.repeat) return false;
    switch (key) {
      case '1':
      case '2':
      case '3':
        this.setBrush(Number(key) - 1);
        return true;
      case 'c':
        this.setPutBack(false);
        return true;
      case 'x':
        this.setPutBack(!this.putBack);
        return true;
      case 's':
        this.setSymmetric();
        return true;
      case 'k':
        this.setTool('knife');
        return true;
      case 'p':
        this.setTool('pixels');
        return true;
      case 'r':
        this.setTool('corner');
        return true;
      case 'n':
        this.setTool(TOOLS[(TOOLS.indexOf(this.tool) + 1) % TOOLS.length]!);
        return true;
      case 'v':
        this.setZoom(ZOOMS[(ZOOMS.indexOf(this.zoom) + 1) % ZOOMS.length]!);
        return true;
    }
    return false;
  }

  /** Marks the tools and sliders (after Undo, or opening). */
  sync(): void {
    const s = customShape(this.gear, this.slot);
    this.brushButtons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === this.brush));
      b.disabled = this.tool !== 'knife';
    });
    for (const [t, b] of this.toolButtons) b.setAttribute('aria-pressed', String(t === this.tool));
    for (const [z, b] of this.zoomButtons) b.setAttribute('aria-pressed', String(z === this.zoom));
    this.carveButton.setAttribute('aria-pressed', String(!this.putBack));
    this.backButton.setAttribute('aria-pressed', String(this.putBack));
    this.carveButton.disabled = this.backButton.disabled = this.tool === 'corner';
    this.symButton.setAttribute('aria-pressed', String(s ? s.symmetric : true));
    this.undoButton.disabled = this.undoCount() === 0;
    this.resetButton.disabled = s === null;
    this.syncSliders();
    this.queueDraw();
  }

  /** Sizes the views to the pane (on showing and when the window resizes). */
  layout(): void {
    if (!this.shown) return;
    this.queueDraw();
  }

  // ----------------------------------------------------------- the shape

  /** The shape being carved: the slot's, or (carving an uncarved ski) this type's own outline, made the slot's now. */
  private shape(): SkiShape {
    let s = customShape(this.gear, this.slot);
    if (!s) {
      setCustomShape(this.gear, this.slot, startShape(this.gear, 'stock'));
      s = customShape(this.gear, this.slot)!;
    }
    return s;
  }

  /** The edge's depths that the top (outside) or bottom (inside) of the left ski shows. */
  private edge(s: SkiShape, region: 'top' | 'bottom'): Uint8Array {
    return region === 'top' && !s.symmetric ? s.outside : s.inside;
  }

  /** Carves (or puts back) the edge round station k toward `depth`, the brush blending it into the stations either side. */
  private carveEdge(s: SkiShape, region: 'top' | 'bottom', k: number, depth: number, back: boolean): void {
    const arr = this.edge(s, region);
    const r = EDGE_BRUSH[this.brush]!;
    for (let j = Math.max(0, k - r); j <= Math.min(SHAPE_STATIONS - 1, k + r); j++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * Math.abs(j - k)) / (r + 1));
      const cur = arr[j]!;
      const target = Math.round(cur + (depth - cur) * w);
      if (back ? target < cur : target > cur) arr[j] = Math.max(0, Math.min(sideLimit(this.model, j), target));
    }
  }

  /** Cuts (or puts back) an end round point p across toward `depth` (millimeters). */
  private carveEnd(s: SkiShape, region: 'tip' | 'tail', p: number, depth: number, back: boolean): void {
    const cut = region === 'tip' ? s.tipCut : s.tailCut;
    const r = END_BRUSH[this.brush]!;
    const most = cutLimit();
    for (let j = Math.max(0, p - r); j <= Math.min(SHAPE_ACROSS - 1, p + r); j++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * Math.abs(j - p)) / (r + 1));
      // Symmetric: the outside half of each end is kept (clampShape mirrors it), so a stroke on the inside half writes its mirror.
      const q = s.symmetric ? Math.min(j, SHAPE_ACROSS - 1 - j) : j;
      const cur = cut[q]!;
      const target = Math.round(cur + (depth - cur) * w);
      if (back ? target < cur : target > cur) cut[q] = Math.max(0, Math.min(most, target));
    }
  }

  /** Where the pointer is, carved into a region: the station (or point across) and the depth it asks for. */
  private reach(region: Region, x: number, y: number): [number, number] {
    const m = this.model;
    const W = plankHalf(m);
    const half = m.length / 2;
    if (region === 'top' || region === 'bottom') {
      const along = (x - this.x0) / this.xs - half;
      const k = Math.round(((along + half) / m.length) * (SHAPE_STATIONS - 1));
      const inward = region === 'top' ? y - (this.mid - W * this.ys) : this.mid + W * this.ys - y;
      return [Math.max(0, Math.min(SHAPE_STATIONS - 1, k)), Math.max(0, (inward / (W * this.ys)) * 100)];
    }
    const v = Math.max(-1, Math.min(1, (y - this.mid) / (W * this.ys)));
    const p = Math.round(((v + 1) / 2) * (SHAPE_ACROSS - 1));
    const inward = region === 'tip' ? this.x0 + m.length * this.xs - x : x - this.x0;
    return [p, Math.max(0, inward / this.xs / CUT_UNIT)];
  }

  /** Which part of the outline is nearest a point on the top view. */
  private regionAt(x: number, y: number): Region {
    const o = this.outline();
    const half = this.model.length / 2;
    const along = Math.max(-half, Math.min(half, (x - this.x0) / this.xs - half));
    carvedWidths(o, along, WIDTHS);
    const W = plankHalf(this.model);
    const v = Math.max(-1, Math.min(1, (y - this.mid) / (W * this.ys)));
    const dTop = Math.abs(y - (this.mid - WIDTHS[0] * this.ys));
    const dBottom = Math.abs(y - (this.mid + WIDTHS[1] * this.ys));
    const dTip = Math.abs(x - this.px(carvedEnd(o, v, true)));
    const dTail = Math.abs(x - this.px(carvedEnd(o, v, false)));
    const least = Math.min(dTop, dBottom, dTip, dTail);
    return least === dTip ? 'tip' : least === dTail ? 'tail' : least === dTop ? 'top' : 'bottom';
  }

  private apply(region: Region, at: number, depth: number, back: boolean): void {
    const s = this.shape();
    if (region === 'top' || region === 'bottom') this.carveEdge(s, region, at, depth, back);
    else this.carveEnd(s, region, at, depth, back);
    clampShape(this.model, s);
    this.host.changed();
    this.queueDraw();
  }

  /** A keyboard (or pad) step at the cursor: deeper (+) or back (-). */
  private keyCarve(steps: number): void {
    const [region, at] = cursorPlace(this.cursor);
    const fresh = !this.keyTimer;
    if (fresh) this.host.remember();
    const s = this.shape();
    if (this.tool === 'corner') {
      // The corner the cursor is nearest; a burst of presses grows one circle over the shape as it was before it.
      const corner = cursorCorner(region, at);
      if (fresh || !this.cornerFrom || this.corner?.tip !== corner.tip || this.corner.top !== corner.top) {
        this.corner = corner;
        this.cornerFrom = cloneShape(s);
        this.cornerRadius = this.radiusNow(s, corner);
      }
      this.cornerRadius = Math.max(0, Math.min(2 * plankHalf(this.model), this.cornerRadius + steps * CORNER_STEP));
      this.roundCorner(s, this.cornerFrom, corner, this.cornerRadius);
    } else if (region === 'top' || region === 'bottom') {
      const arr = this.edge(s, region);
      if (this.tool === 'pixels') arr[at] = squareStep(arr[at]!, steps, 200 / CELLS_ACROSS);
      else this.carveEdge(s, region, at, arr[at]! + steps * EDGE_STEP, steps < 0);
    } else {
      const cut = region === 'tip' ? s.tipCut : s.tailCut;
      const q = s.symmetric ? Math.min(at, SHAPE_ACROSS - 1 - at) : at;
      if (this.tool === 'pixels') cut[q] = squareStep(cut[q]!, steps, this.model.length / CELLS_ALONG / CUT_UNIT);
      else this.carveEnd(s, region, at, cut[q]! + steps * END_STEP, steps < 0);
    }
    clampShape(this.model, s);
    this.host.changed();
    this.sync();
    clearTimeout(this.keyTimer);
    this.keyTimer = window.setTimeout(() => {
      this.keyTimer = 0;
      this.host.save();
      this.sync();
    }, KEY_SAVE_MS);
  }

  /** Plank or this ski's own outline: throws away the carving, so a carved slot asks twice. */
  private start(from: 'plank' | 'stock'): void {
    const b = from === 'plank' ? this.plankButton : this.stockButton;
    if (!this.confirm(b)) return;
    this.flushKeys();
    this.host.remember();
    setCustomShape(this.gear, this.slot, startShape(this.gear, from));
    this.host.changed();
    this.host.save();
    this.sync();
  }

  /** Back to the ski type's own shape, uncarved. */
  private reset(): void {
    if (customShape(this.gear, this.slot) === null || !this.confirm(this.resetButton)) return;
    this.flushKeys();
    this.host.remember();
    setCustomShape(this.gear, this.slot, null);
    this.host.changed();
    this.host.save();
    this.sync();
  }

  /** A carved slot: the first press arms the button ("Sure?"), the second goes ahead. */
  private confirm(b: HTMLButtonElement): boolean {
    if (customShape(this.gear, this.slot) === null || this.armed === b) {
      this.disarm();
      return true;
    }
    this.disarm();
    this.armed = b;
    b.classList.add('is-armed');
    const name = b.querySelector('.editor-tool-name')!;
    b.dataset.name = name.textContent ?? '';
    name.textContent = 'Sure? Press again';
    this.armTimer = window.setTimeout(() => this.disarm(), CONFIRM_MS);
    return false;
  }

  private disarm(): void {
    clearTimeout(this.armTimer);
    const b = this.armed;
    if (!b) return;
    this.armed = null;
    b.classList.remove('is-armed');
    b.querySelector('.editor-tool-name')!.textContent = b.dataset.name ?? '';
  }

  private setBrush(i: number): void {
    this.brush = i;
    this.sync();
  }

  private setTool(t: Tool): void {
    this.flushKeys();
    this.tool = t;
    this.sync();
  }

  /** The whole ski, or zoomed onto the tip or the tail (the side view gives way); the cursor moves into view. */
  private setZoom(z: Zoom): void {
    this.zoom = z;
    const o = this.outline();
    if (!this.visible(this.cursor, o)) this.cursor = z === 'tail' ? 2 * SHAPE_STATIONS + SHAPE_ACROSS + (SHAPE_ACROSS >> 1) : SHAPE_STATIONS + (SHAPE_ACROSS >> 1);
    this.sync();
  }

  /** Along the ski (m), the part the top view shows. */
  private viewRange(): [number, number] {
    const half = this.model.length / 2;
    // Zoomed, the end sits a little in from the view's edge, so a corner never touches it.
    return this.zoom === 'tip' ? [half + ZOOM_MARGIN - ZOOM_SPAN, half + ZOOM_MARGIN] : this.zoom === 'tail' ? [-half - ZOOM_MARGIN, -half - ZOOM_MARGIN + ZOOM_SPAN] : [-half, half];
  }

  /** Whether a place on the cursor's loop is in view. */
  private visible(i: number, o: CarvedOutline): boolean {
    if (this.zoom === 'whole') return true;
    const [region, at] = cursorPlace(i);
    const half = this.model.length / 2;
    const along = region === 'tip' ? o.tipEnd[at]! : region === 'tail' ? o.tailEnd[at]! : -half + (this.model.length * at) / (SHAPE_STATIONS - 1);
    const [a0, a1] = this.viewRange();
    return along >= a0 - 1e-9 && along <= a1 + 1e-9;
  }

  /** The cursor `delta` places round the loop, skipping what's out of view. */
  private moveCursor(delta: number): void {
    const o = this.outline();
    let i = (this.cursor + delta + LOOP) % LOOP;
    const dir = delta < 0 ? -1 : 1;
    for (let n = 0; n < LOOP && !this.visible(i, o); n++) i = (i + dir + LOOP) % LOOP;
    this.cursor = i;
    this.queueDraw();
  }

  private setPutBack(on: boolean): void {
    this.putBack = on;
    this.sync();
  }

  /** Symmetric on copies the inside edge onto the outside, and each end's outside half onto its inside (Undo brings them back). */
  private setSymmetric(): void {
    this.flushKeys();
    this.host.remember();
    const s = this.shape();
    s.symmetric = !s.symmetric;
    clampShape(this.model, s);
    this.host.changed();
    this.host.save();
    this.sync();
  }

  /** A rocker slider moved: the length runs from the end in (the start's steps backward), the height up. */
  private slide(key: RockerKey | 'camber', value: number): void {
    if (!this.sliding) {
      this.sliding = true;
      this.flushKeys();
      this.host.remember();
    }
    const s = this.shape();
    if (key === 'camber') s.camber = value;
    else if (key === 'tipLength') s.tipStart = SHAPE_STEPS - value;
    else if (key === 'tailLength') s.tailStart = SHAPE_STEPS - value;
    else s[key] = value;
    clampShape(this.model, s);
    this.host.changed();
    this.syncSliders();
    this.queueDraw();
  }

  private endSlide(): void {
    if (!this.sliding) return;
    this.sliding = false;
    this.host.save();
    this.sync();
  }

  private syncSliders(): void {
    const o = this.outline();
    const half = this.model.length / 2;
    const s = customShape(this.gear, this.slot);
    for (const end of ['tip', 'tail'] as const) {
      const rise = o[end];
      const length = this.sliders[`${end}Length`];
      const height = this.sliders[`${end}Height`];
      // An uncarved ski shows its type's own rockers (as the stock shape would start them).
      const st = s ? s[`${end}Start`] : stockSteps(this.model, end).start;
      const ht = s ? s[`${end}Height`] : stockSteps(this.model, end).height;
      if (!this.sliding || document.activeElement !== length.input) length.input.value = String(SHAPE_STEPS - st);
      if (!this.sliding || document.activeElement !== height.input) height.input.value = String(ht);
      length.value.textContent = `${Math.round((half - rise.start) * 100)} cm`;
      height.value.textContent = `${Math.round(rise.height * 100)} cm`;
    }
    const camber = this.camber;
    if (!this.sliding || document.activeElement !== camber.input) camber.input.value = String(s ? s.camber : CAMBER_FLAT);
    const mm = Math.round(o.camber * 1000);
    camber.value.textContent = mm === 0 ? 'Flat' : mm > 0 ? `${mm} mm` : `−${-mm} mm`;
  }

  // ---------------------------------------------------------- the mouse

  private listenPointer(): void {
    const c = this.top;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      c.focus({ preventScroll: true });
      this.flushKeys();
      const [x, y] = this.local(e);
      this.host.remember();
      c.setPointerCapture(e.pointerId);
      this.stroke = this.tool;
      this.lastX = x;
      this.lastY = y;
      if (this.tool === 'pixels') {
        this.pixelsAt(x, y, x, y, this.putBack || e.shiftKey);
        return;
      }
      if (this.tool === 'corner') {
        const s = this.shape();
        this.corner = { tip: x > this.px(0), top: y < this.mid };
        this.cornerFrom = cloneShape(s);
        this.cornerTo(x, y);
        return;
      }
      const region = this.regionAt(x, y);
      const [at, depth] = this.reach(region, x, y);
      this.dragging = region;
      this.lastAt = at;
      this.lastDepth = depth;
      this.apply(region, at, depth, this.putBack || e.shiftKey);
    });
    c.addEventListener('pointermove', (e) => {
      const [x, y] = this.local(e);
      if (this.stroke === 'pixels') {
        this.pixelsAt(this.lastX, this.lastY, x, y, this.putBack || e.shiftKey);
        this.lastX = x;
        this.lastY = y;
        return;
      }
      if (this.stroke === 'corner') {
        this.cornerTo(x, y);
        return;
      }
      const region = this.dragging;
      if (!region) {
        this.hover = this.regionAt(x, y);
        this.hoverX = x;
        this.hoverY = y;
        this.queueDraw();
        return;
      }
      const [at, depth] = this.reach(region, x, y);
      const back = this.putBack || e.shiftKey;
      // A fast drag skips stations: carve each one between, its depth on the straight line between the two.
      const n = Math.abs(at - this.lastAt);
      const s = this.shape();
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const k = Math.round(this.lastAt + (at - this.lastAt) * t);
        const d = this.lastDepth + (depth - this.lastDepth) * t;
        if (region === 'top' || region === 'bottom') this.carveEdge(s, region, k, d, back);
        else this.carveEnd(s, region, k, d, back);
      }
      if (n === 0) this.apply(region, at, depth, back);
      else {
        clampShape(this.model, s);
        this.host.changed();
        this.queueDraw();
      }
      this.lastAt = at;
      this.lastDepth = depth;
    });
    c.addEventListener('pointerleave', () => {
      if (this.dragging) return;
      this.hover = null;
      this.queueDraw();
    });
    const end = (): void => this.endDrag();
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('lostpointercapture', end);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private endDrag(): void {
    if (!this.stroke) return;
    this.stroke = null;
    this.dragging = null;
    this.corner = null;
    this.cornerFrom = null;
    this.host.save();
    this.sync();
  }

  // ------------------------------------------------- pixels and round corners

  /** The square under a point of the top view: its column along (0 at the tail) and row across (0 at the outside edge), or null off the plank. */
  private cellAt(x: number, y: number): [number, number] | null {
    const m = this.model;
    const t = ((x - this.x0) / this.xs) / m.length;
    const v = (y - this.mid) / (plankHalf(m) * this.ys);
    if (t < 0 || t > 1 || v < -1 || v > 1) return null;
    return [Math.min(CELLS_ALONG - 1, Math.floor(t * CELLS_ALONG)), Math.min(CELLS_ACROSS - 1, Math.floor(((v + 1) / 2) * CELLS_ACROSS))];
  }

  /** Pixels along a drag from (x0, y0) to (x1, y1): every square the pointer passes, taken off or put back. */
  private pixelsAt(x0: number, y0: number, x1: number, y1: number, back: boolean): void {
    const s = this.shape();
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
    let lastC = -1;
    let lastR = -1;
    for (let i = n === 1 && x0 === x1 && y0 === y1 ? 1 : 0; i <= n; i++) {
      const cell = this.cellAt(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
      if (!cell || (cell[0] === lastC && cell[1] === lastR)) continue;
      [lastC, lastR] = cell;
      this.pixel(s, lastC, lastR, back);
    }
    clampShape(this.model, s);
    this.host.changed();
    this.queueDraw();
  }

  /**
   * Takes off (or puts back) square (c, r) with everything outside it, toward
   * whichever is nearer, an edge or an end: the outline stays one piece, no
   * holes. Off an end, its two points across go in to the square's inner
   * side; off an edge, its two stations do.
   */
  private pixel(s: SkiShape, c: number, r: number, back: boolean): void {
    const toEnd = Math.min(c, CELLS_ALONG - 1 - c);
    const toEdge = Math.min(r, CELLS_ACROSS - 1 - r);
    if (toEnd <= toEdge) {
      const cut = c >= CELLS_ALONG / 2 ? s.tipCut : s.tailCut;
      const depth = Math.min(cutLimit(), Math.round(((back ? toEnd : toEnd + 1) * this.model.length) / CELLS_ALONG / CUT_UNIT));
      for (const p of [r, r + 1]) {
        const q = s.symmetric ? Math.min(p, SHAPE_ACROSS - 1 - p) : p;
        if (back ? depth < cut[q]! : depth > cut[q]!) cut[q] = depth;
      }
      return;
    }
    const arr = this.edge(s, r < CELLS_ACROSS / 2 ? 'top' : 'bottom');
    const depth = Math.round(((back ? toEdge : toEdge + 1) * 200) / CELLS_ACROSS);
    for (const k of [c, c + 1]) {
      const d = Math.min(sideLimit(this.model, k), depth);
      if (back ? d < arr[k]! : d > arr[k]!) arr[k] = d;
    }
  }

  /** Round corner: the radius is how far the pointer is from the plank's corner. */
  private cornerTo(x: number, y: number): void {
    const corner = this.corner;
    if (!corner || !this.cornerFrom) return;
    const m = this.model;
    const cx = this.px(corner.tip ? m.length / 2 : -m.length / 2);
    const cy = this.mid + (corner.top ? -1 : 1) * plankHalf(m) * this.ys;
    this.cornerRadius = Math.min(2 * plankHalf(m), Math.hypot((x - cx) / this.xs, (y - cy) / this.ys));
    const s = this.shape();
    this.roundCorner(s, this.cornerFrom, corner, this.cornerRadius);
    this.host.changed();
    this.queueDraw();
  }

  /**
   * Lays a quarter circle of radius `R` (m) over `from` at a corner of the
   * plank: the end's points and the edge's stations within R of the corner
   * go in to the circle, wherever `from` isn't already deeper.
   */
  private roundCorner(s: SkiShape, from: SkiShape, corner: { tip: boolean; top: boolean }, R: number): void {
    s.inside.set(from.inside);
    s.outside.set(from.outside);
    s.tipCut.set(from.tipCut);
    s.tailCut.set(from.tailCut);
    const m = this.model;
    const W = plankHalf(m);
    const arc = (d: number): number => (d >= R ? 0 : R - Math.sqrt(R * R - (R - d) * (R - d)));
    const cut = corner.tip ? s.tipCut : s.tailCut;
    const n = SHAPE_ACROSS - 1;
    for (let p = 0; p <= n; p++) {
      const fromEdge = corner.top ? p : n - p;
      const d = arc((fromEdge * 2 * W) / n);
      if (d <= 0) continue;
      const q = s.symmetric ? Math.min(p, n - p) : p;
      cut[q] = Math.max(cut[q]!, Math.min(cutLimit(), Math.round(d / CUT_UNIT)));
    }
    const arr = this.edge(s, corner.top ? 'top' : 'bottom');
    for (let k = 0; k < SHAPE_STATIONS; k++) {
      const d = arc(((corner.tip ? SHAPE_STATIONS - 1 - k : k) * m.length) / (SHAPE_STATIONS - 1));
      if (d <= 0) continue;
      arr[k] = Math.max(arr[k]!, Math.min(sideLimit(m, k), Math.round((d / W) * 100)));
    }
    clampShape(m, s);
  }

  /** A corner's radius as it is now, read off its end's outermost point (a round corner's cut there is its radius). */
  private radiusNow(s: SkiShape, corner: { tip: boolean; top: boolean }): number {
    const cut = corner.tip ? s.tipCut : s.tailCut;
    const p = corner.top ? 0 : SHAPE_ACROSS - 1;
    return cut[s.symmetric ? 0 : p]! * CUT_UNIT;
  }

  /** A pointer's place on the top view, in CSS px from its top left. */
  private local(e: PointerEvent): [number, number] {
    const r = this.top.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  // -------------------------------------------------------------- drawing

  private outline(): CarvedOutline {
    const s = customShape(this.gear, this.slot) ?? startShape(this.gear, 'stock');
    return carvedOutline(this.model, s, -1);
  }

  /** The top view's x for a place along the ski (m from its middle). */
  private px(along: number): number {
    return this.x0 + (along + this.model.length / 2) * this.xs;
  }

  queueDraw(): void {
    if (this.drawQueued || !this.shown) return;
    this.drawQueued = true;
    requestAnimationFrame(() => {
      this.drawQueued = false;
      if (this.shown) this.draw();
    });
  }

  private draw(): void {
    const width = contentWidth(this.top.parentElement!);
    if (width <= 0) return;
    const m = this.model;
    const W = plankHalf(m);
    const half = m.length / 2;
    const pad = 10;
    const zoomed = this.zoom !== 'whole';
    const [a0, a1] = this.viewRange();
    const wholeXs = (width - 2 * pad) / m.length;
    // Zoomed, taller, but never past a third of a short window (a phone on its side).
    const ski = zoomed ? Math.max(TOP_SKI, Math.min(ZOOM_SKI, Math.round(window.innerHeight * 0.3))) : TOP_SKI;
    const above = zoomed ? ZOOM_STRIP : TOP_PAD;
    this.xs = (width - 2 * pad) / (a1 - a0);
    this.ys = ski / 2 / W;
    this.x0 = pad - (a0 + half) * this.xs;
    this.mid = above + ski / 2;
    const height = ski + above + TOP_PAD;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ctx = sizeCanvas(this.top, width, height, dpr);
    if (!ctx) return;
    const o = this.outline();
    const plankTop = this.mid - W * this.ys;
    const plankBottom = this.mid + W * this.ys;
    const left = this.px(-half);
    const right = this.px(half);

    // The boots' binding, where nothing is carved past the ski's own outline.
    const toe = this.px(-m.mount + CONFIG.carve.bindingToe);
    const heel = this.px(-m.mount - CONFIG.carve.bindingHeel);
    ctx.fillStyle = 'rgb(255 255 255 / 0.07)';
    ctx.fillRect(heel, 2, toe - heel, height - 4);
    // The plank, faint: the most wood there is.
    ctx.fillStyle = 'rgb(255 255 255 / 0.05)';
    ctx.fillRect(left, plankTop, right - left, plankBottom - plankTop);
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgb(255 255 255 / 0.3)';
    ctx.strokeRect(left + 0.5, plankTop + 0.5, right - left - 1, plankBottom - plankTop - 1);

    // The ski, painted (stretched across: the paint is drawn at the along scale, then made tall).
    const id = customId(this.gear, this.slot);
    // Zoomed, the paint is drawn at the whole view's scale and blown up (a ski's worth at zoom would be a huge canvas every redraw).
    paintSkis(this.off, gearType(this.gear), skiGraphic(this.gear as SkiId, id), false, wholeXs, LEFT, W);
    ctx.setLineDash([]);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.off, left, plankTop, right - left, plankBottom - plankTop);

    // The limits: the most each edge may be carved, and each end.
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgb(255 196 64 / 0.75)';
    ctx.beginPath();
    for (const sign of [-1, 1]) {
      for (let k = 0; k < SHAPE_STATIONS; k++) {
        const x = this.px(-half + (m.length * k) / (SHAPE_STATIONS - 1));
        const d = (sideLimit(m, k) / 100) * W * this.ys;
        const y = sign < 0 ? plankTop + d : plankBottom - d;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    const cut = cutLimit() * CUT_UNIT * this.xs;
    ctx.moveTo(right - cut, plankTop);
    ctx.lineTo(right - cut, plankBottom);
    ctx.moveTo(left + cut, plankTop);
    ctx.lineTo(left + cut, plankBottom);
    ctx.stroke();

    // Pixels, zoomed: the squares (drawn whole only, where they're a few pixels wide).
    if (zoomed && this.tool === 'pixels') {
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgb(255 255 255 / 0.14)';
      ctx.beginPath();
      for (let c = 0; c <= CELLS_ALONG; c++) {
        const x = Math.round(this.px(-half + (m.length * c) / CELLS_ALONG)) + 0.5;
        if (x < 0 || x > width) continue;
        ctx.moveTo(x, plankTop);
        ctx.lineTo(x, plankBottom);
      }
      for (let r = 0; r <= CELLS_ACROSS; r++) {
        const y = Math.round(plankTop + ((plankBottom - plankTop) * r) / CELLS_ACROSS) + 0.5;
        ctx.moveTo(Math.max(0, left), y);
        ctx.lineTo(Math.min(width, right), y);
      }
      ctx.stroke();
    }

    // Zoomed: a strip across the top, the whole ski, the part in view lit.
    if (zoomed) {
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgb(255 255 255 / 0.2)';
      ctx.fillRect(pad, 6, width - 2 * pad, 3);
      ctx.fillStyle = '#ffc440';
      ctx.fillRect(pad + (a0 + half) * wholeXs, 3, (a1 - a0) * wholeXs, 9);
    }

    // The outline as carved.
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f4f8fc';
    ctx.beginPath();
    this.trace(ctx, o);
    ctx.closePath();
    ctx.stroke();

    // Where the pointer would carve, or the keyboard's cursor.
    const focused = document.activeElement === this.top;
    if (this.hover && !this.stroke) {
      if (this.tool === 'knife') this.mark(ctx, o, this.hover, ...this.reach(this.hover, this.hoverX, this.hoverY), false);
      else if (this.tool === 'pixels') this.markCell(ctx, this.hoverX, this.hoverY);
      else this.markCorner(ctx, { tip: this.hoverX > this.px(0), top: this.hoverY < this.mid }, 0);
    }
    if (this.stroke === 'corner' && this.corner) this.markCorner(ctx, this.corner, this.cornerRadius);
    if (focused) {
      const [region, at] = cursorPlace(this.cursor);
      this.mark(ctx, o, region, at, -1, true);
    }

    const s = customShape(this.gear, this.slot);
    const [region, at] = cursorPlace(this.cursor);
    const where = region === 'top' ? 'Outside edge' : region === 'bottom' ? 'Inside edge' : region === 'tip' ? 'Tip' : 'Tail';
    const what = s ? (s.symmetric ? 'Carved, symmetric' : 'Carved, each edge its own') : 'Uncarved (this ski’s own shape)';
    const view = zoomed ? ` Zoomed onto the ${this.zoom}.` : '';
    this.status.textContent = focused ? `${what}.${view} Cursor: ${where}, ${at + 1} of ${region === 'top' || region === 'bottom' ? SHAPE_STATIONS : SHAPE_ACROSS}` : `${what}.${view}`;
    // Zoomed, the top view takes the side view's place.
    this.side.hidden = zoomed;
    this.sideLabel.hidden = zoomed;
    if (!zoomed) this.drawSide(width, dpr, o);
  }

  /** Pixels: the square under the pointer, lit red (take off) or green (put back). */
  private markCell(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const cell = this.cellAt(x, y);
    if (!cell) return;
    const m = this.model;
    const half = m.length / 2;
    const W = plankHalf(m);
    const x0 = this.px(-half + (m.length * cell[0]) / CELLS_ALONG);
    const x1 = this.px(-half + (m.length * (cell[0] + 1)) / CELLS_ALONG);
    const y0 = this.mid + (-1 + (2 * cell[1]) / CELLS_ACROSS) * W * this.ys;
    const y1 = this.mid + (-1 + (2 * (cell[1] + 1)) / CELLS_ACROSS) * W * this.ys;
    ctx.fillStyle = this.putBack ? 'rgb(120 220 140 / 0.8)' : 'rgb(255 92 72 / 0.85)';
    ctx.fillRect(x0, y0, Math.max(2, x1 - x0), Math.max(2, y1 - y0));
  }

  /** Round corner: a dot on the plank's corner, and the circle a radius `R` (m) lays there. */
  private markCorner(ctx: CanvasRenderingContext2D, corner: { tip: boolean; top: boolean }, R: number): void {
    const m = this.model;
    const W = plankHalf(m);
    const cx = this.px(corner.tip ? m.length / 2 : -m.length / 2);
    const cy = this.mid + (corner.top ? -1 : 1) * W * this.ys;
    ctx.fillStyle = 'rgb(255 92 72 / 0.95)';
    ctx.strokeStyle = ctx.fillStyle;
    if (R > 0) {
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cx + (corner.tip ? -R : R) * this.xs, cy + (corner.top ? R : -R) * this.ys, R * this.xs, R * this.ys, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    dot(ctx, cx, cy, false);
  }

  /** The carved outline round the top view: the outside edge tail to tip, the tip, the inside edge back, the tail. */
  private trace(ctx: CanvasRenderingContext2D, o: CarvedOutline): void {
    const half = this.model.length / 2;
    const n = SHAPE_ACROSS - 1;
    const endAt = (p: number, tip: boolean): [number, number] => {
      const along = (tip ? o.tipEnd : o.tailEnd)[p]!;
      carvedWidths(o, along, WIDTHS);
      const top = this.mid - WIDTHS[0] * this.ys;
      const span = (WIDTHS[0] + WIDTHS[1]) * this.ys;
      return [this.px(along), top + (p / n) * span];
    };
    const tail0 = o.tailEnd[0]!;
    const tip0 = o.tipEnd[0]!;
    ctx.moveTo(...endAt(0, false));
    for (let k = 0; k < SHAPE_STATIONS; k++) {
      const along = -half + (2 * half * k) / (SHAPE_STATIONS - 1);
      if (along <= tail0 || along >= tip0) continue;
      ctx.lineTo(this.px(along), this.mid - o.left[k]! * this.ys);
    }
    for (let p = 0; p <= n; p++) ctx.lineTo(...endAt(p, true));
    const tipN = o.tipEnd[n]!;
    const tailN = o.tailEnd[n]!;
    for (let k = SHAPE_STATIONS - 1; k >= 0; k--) {
      const along = -half + (2 * half * k) / (SHAPE_STATIONS - 1);
      if (along <= tailN || along >= tipN) continue;
      ctx.lineTo(this.px(along), this.mid + o.right[k]! * this.ys);
    }
    for (let p = n; p >= 0; p--) ctx.lineTo(...endAt(p, false));
  }

  /** The brush's reach round a station (or point across) on the outline; `depth` < 0 marks where the outline is now. */
  private mark(ctx: CanvasRenderingContext2D, o: CarvedOutline, region: Region, at: number, depth: number, cursor: boolean): void {
    const m = this.model;
    const half = m.length / 2;
    const W = plankHalf(m);
    ctx.fillStyle = this.putBack ? 'rgb(120 220 140 / 0.9)' : 'rgb(255 92 72 / 0.95)';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 3;
    ctx.beginPath();
    const knife = this.tool === 'knife';
    if (region === 'top' || region === 'bottom') {
      const r = knife ? EDGE_BRUSH[this.brush]! : 0;
      const k0 = Math.max(0, at - r);
      const k1 = Math.min(SHAPE_STATIONS - 1, at + r);
      for (let k = k0; k <= k1; k++) {
        const x = this.px(-half + (m.length * k) / (SHAPE_STATIONS - 1));
        const y = region === 'top' ? this.mid - o.left[k]! * this.ys : this.mid + o.right[k]! * this.ys;
        if (k === k0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const x = this.px(-half + (m.length * at) / (SHAPE_STATIONS - 1));
      const y = depth >= 0 ? (region === 'top' ? this.mid - W * this.ys + (depth / 100) * W * this.ys : this.mid + W * this.ys - (depth / 100) * W * this.ys) : region === 'top' ? this.mid - o.left[at]! * this.ys : this.mid + o.right[at]! * this.ys;
      dot(ctx, x, y, cursor);
      return;
    }
    const r = knife ? END_BRUSH[this.brush]! : 0;
    const tip = region === 'tip';
    const n = SHAPE_ACROSS - 1;
    const pointAt = (p: number): [number, number] => {
      const along = (tip ? o.tipEnd : o.tailEnd)[p]!;
      carvedWidths(o, along, WIDTHS);
      return [this.px(along), this.mid - WIDTHS[0] * this.ys + (p / n) * (WIDTHS[0] + WIDTHS[1]) * this.ys];
    };
    const p0 = Math.max(0, at - r);
    const p1 = Math.min(n, at + r);
    ctx.moveTo(...pointAt(p0));
    for (let p = p0 + 1; p <= p1; p++) ctx.lineTo(...pointAt(p));
    ctx.stroke();
    const [ex, ey] = pointAt(at);
    const x = depth >= 0 ? (tip ? this.px(half - depth * CUT_UNIT) : this.px(-half + depth * CUT_UNIT)) : ex;
    dot(ctx, x, ey, cursor);
  }

  /** The side view: the base's line with the rockers, the binding and how high a rocker may go. */
  private drawSide(width: number, dpr: number, o: CarvedOutline): void {
    const ctx = sizeCanvas(this.side, width, SIDE_H, dpr);
    if (!ctx) return;
    const m = this.model;
    const half = m.length / 2;
    const most = Math.max(rockerRange(m, 'tip').heightMax, rockerRange(m, 'tail').heightMax);
    const base = SIDE_H - 12;
    const zs = Math.min(this.xs, (base - 8) / most);
    const toe = this.px(-m.mount + CONFIG.carve.bindingToe);
    const heel = this.px(-m.mount - CONFIG.carve.bindingHeel);
    ctx.fillStyle = 'rgb(255 255 255 / 0.07)';
    ctx.fillRect(heel, 0, toe - heel, SIDE_H);
    // The snow, and how high a rocker may go.
    ctx.fillStyle = 'rgb(244 248 252 / 0.18)';
    ctx.fillRect(0, base + 3, width, 2);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgb(255 196 64 / 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.px(-half), base - most * zs);
    ctx.lineTo(this.px(half), base - most * zs);
    ctx.stroke();
    ctx.setLineDash([]);
    // The ski: as thick as a few pixels, in its sidewall color.
    const palette = customPalette(this.gear, this.slot);
    const wall = palette[customSidewall(this.gear, this.slot)] ?? '#f4f8fc';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0a1a2c';
    ctx.beginPath();
    const steps = 96;
    const from = o.tailEnd.reduce((a, b) => Math.min(a, b), half);
    const to = o.tipEnd.reduce((a, b) => Math.max(a, b), -half);
    for (let i = 0; i <= steps; i++) {
      const along = from + ((to - from) * i) / steps;
      const x = this.px(along);
      // With its camber's arch (milestone 42): the editor shows the ski off the snow.
      const y = base - (carvedRise(o, along) + carvedArch(o, along)) * zs;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = wall;
    ctx.stroke();
    // Where each rocker starts.
    ctx.fillStyle = '#ffc440';
    for (const end of ['tip', 'tail'] as const) {
      const at = (end === 'tip' ? 1 : -1) * o[end].start;
      ctx.fillRect(this.px(at) - 1, base + 1, 2, 7);
    }
  }
}

const WIDTHS: [number, number] = [0, 0];

/** Pixels by keys: one square deeper (steps > 0) or back, from `cur` (a square is `size` in the data's units). */
function squareStep(cur: number, steps: number, size: number): number {
  const at = steps > 0 ? Math.floor(cur / size + 1e-6) + steps : Math.ceil(cur / size - 1e-6) + steps;
  return Math.max(0, Math.round(Math.max(0, at) * size));
}

/** The plank's corner nearest a place on the cursor's loop. */
function cursorCorner(region: Region, at: number): { tip: boolean; top: boolean } {
  if (region === 'top' || region === 'bottom') return { tip: at >= (SHAPE_STATIONS - 1) / 2, top: region === 'top' };
  return { tip: region === 'tip', top: at <= (SHAPE_ACROSS - 1) / 2 };
}

/** A place on the cursor's loop: its region and its station (or point across, top to bottom). */
function cursorPlace(i: number): [Region, number] {
  if (i < SHAPE_STATIONS) return ['top', i];
  i -= SHAPE_STATIONS;
  if (i < SHAPE_ACROSS) return ['tip', i];
  i -= SHAPE_ACROSS;
  if (i < SHAPE_STATIONS) return ['bottom', SHAPE_STATIONS - 1 - i];
  i -= SHAPE_STATIONS;
  return ['tail', SHAPE_ACROSS - 1 - i];
}

/** The rocker steps the stock shape starts with (an uncarved ski's sliders). */
function stockSteps(m: SkiModel, end: 'tip' | 'tail'): { start: number; height: number } {
  const r = rockerRange(m, end);
  const st = r.startMax > r.startMin ? Math.round(((m[end].start - r.startMin) / (r.startMax - r.startMin)) * SHAPE_STEPS) : 0;
  const ht = r.heightMax > 0 ? Math.round((m[end].height / r.heightMax) * SHAPE_STEPS) : 0;
  return { start: Math.max(0, Math.min(SHAPE_STEPS, st)), height: Math.max(0, Math.min(SHAPE_STEPS, ht)) };
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, ring: boolean): void {
  ctx.beginPath();
  ctx.arc(x, y, ring ? 6 : 4, 0, Math.PI * 2);
  if (ring) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffc440';
    ctx.stroke();
  } else ctx.fill();
}

/** Sizes a canvas to CSS px (sharp at the device's pixel ratio) and clears it, drawing in CSS px. */
function sizeCanvas(c: HTMLCanvasElement, width: number, height: number, dpr: number): CanvasRenderingContext2D | null {
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
    c.style.width = `${width}px`;
    c.style.height = `${height}px`;
  }
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function contentWidth(el: HTMLElement): number {
  const style = getComputedStyle(el);
  return Math.floor(el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
}

function span(t: string): HTMLElement {
  const el = document.createElement('span');
  el.textContent = t;
  return el;
}

function edgeLabel(t: string): HTMLElement {
  const el = span(t);
  el.className = 'shape-edge-label';
  return el;
}

function group(name: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'shape-group';
  const l = span(name);
  l.className = 'paint-part editor-label';
  el.appendChild(l);
  return el;
}

function tool(name: string, key: string, onPick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'editor-tool';
  const n = document.createElement('span');
  n.className = 'editor-tool-name';
  n.textContent = name;
  b.appendChild(n);
  if (key) b.appendChild(keycap(key));
  b.addEventListener('click', onPick);
  return b;
}
