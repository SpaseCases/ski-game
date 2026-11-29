import { EDIT_PALETTE, hexCode, OWN_COLORS } from '../core/customSkis.ts';

// Colors of the player's own in both editors (milestone 32; PR 3's hex box
// and row of own colors, with a picker of the game's own in place of the
// browser's). Under the palette: a row of the slot's own colors
// (core/customSkis.ts OWN_COLORS of them, after EDIT_PALETTE in the slot's
// palette), each a chip like the palette's, dashed where a place is free;
// then the picker: a shade square (white to the hue across, dark down) and
// a hue strip beside it, both dragged with the mouse or moved with the
// arrows, and a Hex box with the color they make and Add. Add (or Enter)
// puts the color in the slot's row and paints with it: a code that is one of
// EDIT_PALETTE's picks that chip, a color already in the row picks it, a new
// one takes a free place (or one no square uses). The editor keeps the keys
// out of its shortcuts while the picker has the focus (`owns`). Nothing here
// runs per frame: the square repaints only when the hue changes.

export interface HexHost {
  /** The slot's palette: EDIT_PALETTE's colors, then its own. */
  palette: () => readonly string[];
  /** The index of `hex` in the palette, added as one of its own if new; -1 when they're all in use. */
  add: (hex: string) => number;
  /** Paint with that palette index. */
  pick: (index: number) => void;
}

/** The shade square and hue strip's size in CSS pixels. */
const SQUARE_W = 132;
const SQUARE_H = 76;
const STRIP_W = 16;
/** How far an arrow moves the picker (a fraction of the square or strip; Shift: four times). */
const STEP = 1 / 32;

/** Tells the boxes' ids apart (each editor has one). */
let boxes = 0;

const FULL_TEXT = `Your ${OWN_COLORS} colors are all in use: paint over one to free it.`;
const BAD_TEXT = 'Type a hex code: 6 digits 0 to 9 and a to f, like #ff7a1a.';

export class HexColors {
  /** The slot's own colors (and the empty places left). */
  readonly own: HTMLElement;
  /** The picker: the shade square, the hue strip, the box and Add. */
  readonly el: HTMLElement;
  /** What went wrong with the last code (empty when nothing did). */
  readonly note: HTMLElement;
  private readonly host: HexHost;
  private readonly square: HTMLCanvasElement;
  private readonly strip: HTMLCanvasElement;
  private readonly input: HTMLInputElement;
  private readonly preview: HTMLElement;
  private readonly chips: HTMLButtonElement[] = [];
  private readonly gaps: HTMLElement[] = [];
  /** The picker's color: hue 0 to 1, and how far across (saturation) and up (value) the square, 0 to 1. */
  private h = 0;
  private s = 1;
  private v = 1;
  /** The hue the square was last painted in (-1: not yet). */
  private paintedHue = -1;
  /** What sync last showed (the picked color and the slot's own colors): the editors sync on every painted cell. */
  private synced = '';

  constructor(host: HexHost) {
    this.host = host;

    this.own = document.createElement('div');
    this.own.className = 'editor-chips editor-own';
    this.own.setAttribute('role', 'group');
    this.own.setAttribute('aria-label', 'Your colors');
    for (let k = 0; k < OWN_COLORS; k++) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.addEventListener('click', () => this.host.pick(EDIT_PALETTE.length + k));
      const gap = document.createElement('span');
      gap.className = 'editor-own-gap';
      gap.title = 'A free place for a color of your own: pick one below';
      this.chips.push(chip);
      this.gaps.push(gap);
      this.own.append(chip, gap);
    }

    this.el = document.createElement('div');
    this.el.className = 'editor-hex';
    this.square = canvas('editor-hex-square', SQUARE_W, SQUARE_H, 'Shade: arrows move, Enter adds the color');
    this.strip = canvas('editor-hex-strip', STRIP_W, SQUARE_H, 'Hue: up and down arrows move, Enter adds the color');
    this.drag(this.square, (x, y) => {
      this.s = x;
      this.v = 1 - y;
    });
    this.drag(this.strip, (_, y) => {
      this.h = Math.min(y, 0.999);
    });
    this.square.addEventListener('keydown', (e) => this.nudge(e, true));
    this.strip.addEventListener('keydown', (e) => this.nudge(e, false));

    const side = document.createElement('div');
    side.className = 'editor-hex-side';
    const name = document.createElement('label');
    name.className = 'paint-part';
    name.textContent = 'Hex';
    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.className = 'text-box editor-hex-input';
    this.input.maxLength = 7;
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.placeholder = '#ff7a1a';
    this.input.setAttribute('aria-label', 'Hex color code');
    this.input.id = `editor-hex-${++boxes}`;
    name.htmlFor = this.input.id;
    this.input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      this.useTyped();
    });
    this.input.addEventListener('input', () => {
      const hex = hexCode(this.input.value);
      if (hex) this.show(hex, false);
      this.note.textContent = '';
    });
    const row = document.createElement('div');
    row.className = 'editor-hex-row';
    this.preview = document.createElement('span');
    this.preview.className = 'editor-swatch editor-hex-preview';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'editor-tool editor-hex-add';
    add.textContent = 'Add';
    add.title = 'Add this color to yours and paint with it (Enter)';
    add.addEventListener('click', () => this.useTyped());
    row.append(this.preview, add);
    side.append(name, this.input, row);
    this.el.append(marked(this.square, 'editor-hex-ring'), marked(this.strip, 'editor-hex-bar'), side);

    this.note = document.createElement('p');
    this.note.className = 'editor-hex-note';
    this.note.setAttribute('aria-live', 'polite');
    this.paint();
  }

  /** Whether the key went to the picker (the editor's shortcuts leave it alone). */
  owns(target: EventTarget | null): boolean {
    return target === this.input || target === this.square || target === this.strip;
  }

  /** Shows the slot's own colors, marks the picked one, and sets the picker to it (unless a code is being typed). */
  sync(color: number): void {
    const palette = this.host.palette();
    const key = `${color}|${palette.slice(EDIT_PALETTE.length).join()}|${document.activeElement === this.input}`;
    if (key === this.synced) return;
    this.synced = key;
    this.chips.forEach((chip, k) => {
      const i = EDIT_PALETTE.length + k;
      const hex = palette[i];
      chip.hidden = hex === undefined;
      this.gaps[k]!.hidden = hex !== undefined;
      if (hex === undefined) return;
      chip.style.setProperty('--chip', hex);
      chip.title = hex.toUpperCase();
      chip.setAttribute('aria-label', `Your color ${hex.toUpperCase()}`);
      chip.setAttribute('aria-pressed', String(i === color));
    });
    if (document.activeElement !== this.input) this.show(palette[color] ?? '#000000', true);
  }

  /** Clears the note (an editor opening on another slot). */
  reset(): void {
    this.note.textContent = '';
    this.synced = '';
  }

  /** The picker on `hex`: the square, the strip and the preview (and the box, when `box`). */
  private show(hex: string, box: boolean): void {
    const [h, s, v] = hsvOf(hex);
    // A grey has no hue of its own: keep the strip where it was.
    if (s > 0) this.h = h;
    this.s = s;
    this.v = v;
    this.paint(box ? hex : null);
  }

  /** Repaints the picker from its h, s, v and puts the color in the box (or `hex` when given). */
  private paint(hex: string | null = null): void {
    const color = hex ?? hexOf(this.h, this.s, this.v);
    if (this.paintedHue !== this.h) {
      this.paintedHue = this.h;
      const ctx = this.square.getContext('2d');
      if (ctx) {
        const { width: w, height: hh } = this.square;
        ctx.fillStyle = hexOf(this.h, 1, 1);
        ctx.fillRect(0, 0, w, hh);
        const white = ctx.createLinearGradient(0, 0, w, 0);
        white.addColorStop(0, '#ffffff');
        white.addColorStop(1, 'rgb(255 255 255 / 0)');
        ctx.fillStyle = white;
        ctx.fillRect(0, 0, w, hh);
        const black = ctx.createLinearGradient(0, 0, 0, hh);
        black.addColorStop(0, 'rgb(0 0 0 / 0)');
        black.addColorStop(1, '#000000');
        ctx.fillStyle = black;
        ctx.fillRect(0, 0, w, hh);
      }
      const sctx = this.strip.getContext('2d');
      if (sctx) {
        const g = sctx.createLinearGradient(0, 0, 0, this.strip.height);
        for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, hexOf(k / 6 === 1 ? 0 : k / 6, 1, 1));
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, this.strip.width, this.strip.height);
      }
    }
    // The marks: CSS variables the stylesheet places (a ring on the square, a bar on the strip).
    this.el.style.setProperty('--hex-x', String(this.s));
    this.el.style.setProperty('--hex-y', String(1 - this.v));
    this.el.style.setProperty('--hex-hue', String(this.h));
    this.preview.style.background = color;
    if (document.activeElement !== this.input) this.input.value = color;
    this.square.setAttribute('aria-valuetext', color.toUpperCase());
    this.strip.setAttribute('aria-valuetext', `Hue ${Math.round(this.h * 360)}`);
  }

  /** Dragging on the square or strip: `set` takes where the pointer is, 0 to 1 across and down. */
  private drag(el: HTMLCanvasElement, set: (x: number, y: number) => void): void {
    const at = (e: PointerEvent): void => {
      const r = el.getBoundingClientRect();
      set(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
      this.note.textContent = '';
      this.paint();
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.focus();
      el.setPointerCapture(e.pointerId);
      at(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (el.hasPointerCapture(e.pointerId)) at(e);
    });
  }

  /** The arrows on the square (shade) or the strip (hue); Enter adds the color. */
  private nudge(e: KeyboardEvent, onSquare: boolean): void {
    const step = e.shiftKey ? STEP * 4 : STEP;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.useTyped();
      return;
    } else return;
    e.preventDefault();
    if (onSquare) {
      this.s = clamp(this.s + dx);
      this.v = clamp(this.v - dy);
    } else if (dy !== 0) this.h = (this.h + dy + 1) % 1;
    this.note.textContent = '';
    this.paint();
  }

  private useTyped(): void {
    const hex = hexCode(this.input.value);
    if (!hex) {
      this.note.textContent = BAD_TEXT;
      return;
    }
    const i = this.host.add(hex);
    this.note.textContent = i < 0 ? FULL_TEXT : '';
    if (i >= 0) this.host.pick(i);
  }
}

/** A canvas in a box with its mark (placed by the stylesheet from the picker's CSS variables). */
function marked(c: HTMLCanvasElement, mark: string): HTMLElement {
  const box = document.createElement('span');
  box.className = 'editor-hex-box';
  const m = document.createElement('span');
  m.className = mark;
  m.setAttribute('aria-hidden', 'true');
  box.append(c, m);
  return box;
}

function canvas(className: string, w: number, h: number, label: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = className;
  c.width = w;
  c.height = h;
  c.tabIndex = 0;
  c.setAttribute('role', 'slider');
  c.setAttribute('aria-label', label);
  return c;
}

function clamp(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** "#rrggbb" from hue, saturation and value (each 0 to 1). */
export function hexOf(h: number, s: number, v: number): string {
  const f = (n: number): string => {
    const k = (n + h * 6) % 6;
    const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

/** Hue, saturation and value (each 0 to 1) of "#rrggbb". */
export function hsvOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [h / 6, max === 0 ? 0 : d / max, max];
}
