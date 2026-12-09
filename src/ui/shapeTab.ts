import { CONFIG } from '../config.ts';
import { customId, customShape, customSidewall, customPalette, gearType, setCustomShape, startShape, type Gear } from '../core/customSkis.ts';
import {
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
  private readonly sliders: Record<'tipLength' | 'tipHeight' | 'tailLength' | 'tailHeight', Slider>;
  private readonly undoCount: () => number;
  private readonly stepBack: () => void;

  private gear: Gear = 'park';
  private slot = 0;
  private model: SkiModel = gearType('park').model;
  private brush = 1;
  private putBack = false;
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
    views.append(edgeLabel('Outside edge'), this.top, edgeLabel('Inside edge'), ruler, edgeLabel('From the side'), this.side);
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
    const brushes = group('Brush');
    BRUSH_NAMES.forEach((name, i) => {
      const b = tool(name, String(i + 1), () => this.setBrush(i));
      b.setAttribute('aria-label', `Brush ${['small', 'medium', 'large'][i]}`);
      brushes.appendChild(b);
      this.brushButtons.push(b);
    });
    const knife = group('Knife');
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
    tools.append(start, brushes, knife, this.symButton, this.undoButton, this.resetButton);

    // The rockers: tip and tail, each a length and a height.
    const rockers = document.createElement('div');
    rockers.className = 'shape-rockers';
    const slider = (name: string, key: 'tipLength' | 'tipHeight' | 'tailLength' | 'tailHeight'): Slider => {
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
    this.hover = null;
    this.cursor = 80;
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
          this.cursor = (this.cursor + (e.key === 'ArrowRight' ? big : -big) + LOOP) % LOOP;
          this.queueDraw();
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
    }
    return false;
  }

  /** Marks the tools and sliders (after Undo, or opening). */
  sync(): void {
    const s = customShape(this.gear, this.slot);
    this.brushButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === this.brush)));
    this.carveButton.setAttribute('aria-pressed', String(!this.putBack));
    this.backButton.setAttribute('aria-pressed', String(this.putBack));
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
    if (!this.keyTimer) this.host.remember();
    const s = this.shape();
    if (region === 'top' || region === 'bottom') this.carveEdge(s, region, at, this.edge(s, region)[at]! + steps * EDGE_STEP, steps < 0);
    else {
      const cut = region === 'tip' ? s.tipCut : s.tailCut;
      const q = s.symmetric ? Math.min(at, SHAPE_ACROSS - 1 - at) : at;
      this.carveEnd(s, region, at, cut[q]! + steps * END_STEP, steps < 0);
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
  private slide(key: 'tipLength' | 'tipHeight' | 'tailLength' | 'tailHeight', value: number): void {
    if (!this.sliding) {
      this.sliding = true;
      this.flushKeys();
      this.host.remember();
    }
    const s = this.shape();
    if (key === 'tipLength') s.tipStart = SHAPE_STEPS - value;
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
      const region = this.regionAt(x, y);
      const [at, depth] = this.reach(region, x, y);
      this.host.remember();
      c.setPointerCapture(e.pointerId);
      this.dragging = region;
      this.lastAt = at;
      this.lastDepth = depth;
      this.apply(region, at, depth, this.putBack || e.shiftKey);
    });
    c.addEventListener('pointermove', (e) => {
      const [x, y] = this.local(e);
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
    if (!this.dragging) return;
    this.dragging = null;
    this.host.save();
    this.sync();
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
    this.xs = (width - 2 * pad) / m.length;
    this.ys = TOP_SKI / 2 / W;
    this.x0 = pad;
    this.mid = TOP_PAD + TOP_SKI / 2;
    const height = TOP_SKI + 2 * TOP_PAD;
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
    paintSkis(this.off, gearType(this.gear), skiGraphic(this.gear as SkiId, id), false, this.xs, LEFT, W);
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
    if (this.hover && !this.dragging) this.mark(ctx, o, this.hover, ...this.reach(this.hover, this.hoverX, this.hoverY), false);
    if (focused) {
      const [region, at] = cursorPlace(this.cursor);
      this.mark(ctx, o, region, at, -1, true);
    }

    const s = customShape(this.gear, this.slot);
    const [region, at] = cursorPlace(this.cursor);
    const where = region === 'top' ? 'Outside edge' : region === 'bottom' ? 'Inside edge' : region === 'tip' ? 'Tip' : 'Tail';
    const what = s ? (s.symmetric ? 'Carved, symmetric' : 'Carved, each edge its own') : 'Uncarved (this ski’s own shape)';
    this.status.textContent = focused ? `${what}. Cursor: ${where}, ${at + 1} of ${region === 'top' || region === 'bottom' ? SHAPE_STATIONS : SHAPE_ACROSS}` : what;
    this.drawSide(width, dpr, o);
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
    if (region === 'top' || region === 'bottom') {
      const r = EDGE_BRUSH[this.brush]!;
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
    const r = END_BRUSH[this.brush]!;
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
