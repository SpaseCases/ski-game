// The editors' color picker by hex code (milestone 32): a shade square to
// drag across (white to the hue left to right, to black downward), a hue
// strip under it, and a box to type the code in. Dragging shows the color
// in the swatch and the box as it goes; letting go, Enter on the square, the
// strip or the box, or Use picks it (`onPick`, which adds it to the
// design's own colors, shown by `OwnColors` after the palette). The arrows move the square's spot (Shift a
// bigger step) and the strip's hue, so it works without a mouse; the pad's
// A clicks a focused part, which picks. Built by hand (no library: CLAUDE.md
// asks first for any dependency, and pickers off the shelf go by mouse only).
// It draws only when something changes, never per frame; it's in the
// obfuscation's EXCLUDE anyway, since a drag reads it on every pointer move.

const HEX = /^#?([0-9a-f]{6})$/i;
/** The arrows' steps: of the square's 0 to 1, and of the hue's 360 degrees (Shift: the second). */
const STEP = [0.02, 0.1] as const;
const HUE_STEP = [3, 20] as const;

export class HexPicker {
  readonly el: HTMLElement;
  private readonly square: HTMLCanvasElement;
  private readonly hueStrip: HTMLCanvasElement;
  private readonly box: HTMLInputElement;
  private readonly swatch: HTMLElement;
  /** Hue (0 to 360), saturation and value (0 to 1). */
  private h = 200;
  private s = 0.7;
  private v = 0.8;
  private dragging: 'square' | 'hue' | null = null;
  private readonly onPick: (hex: string) => void;

  constructor(onPick: (hex: string) => void) {
    this.onPick = onPick;
    this.el = document.createElement('div');
    this.el.className = 'hex-picker';
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', 'Any color, by hex code');
    this.square = document.createElement('canvas');
    this.square.className = 'hex-square';
    this.square.width = 128;
    this.square.height = 64;
    this.square.tabIndex = 0;
    this.square.setAttribute('role', 'slider');
    this.square.setAttribute('aria-label', 'Shade: arrows move, Enter picks');
    this.hueStrip = document.createElement('canvas');
    this.hueStrip.className = 'hex-hue';
    this.hueStrip.width = 128;
    this.hueStrip.height = 12;
    this.hueStrip.tabIndex = 0;
    this.hueStrip.setAttribute('role', 'slider');
    this.hueStrip.setAttribute('aria-label', 'Hue: arrows move, Enter picks');
    const row = document.createElement('div');
    row.className = 'hex-row';
    this.swatch = document.createElement('span');
    this.swatch.className = 'editor-swatch';
    this.box = document.createElement('input');
    this.box.type = 'text';
    this.box.className = 'hex-box';
    this.box.maxLength = 7;
    this.box.spellcheck = false;
    this.box.autocomplete = 'off';
    this.box.setAttribute('aria-label', 'Hex code, like #ff3366: Enter picks it');
    const use = document.createElement('button');
    use.type = 'button';
    use.className = 'editor-tool hex-use';
    use.textContent = 'Use';
    use.addEventListener('click', () => this.pickBox());
    row.append(this.swatch, this.box, use);
    this.el.append(this.square, this.hueStrip, row);
    this.box.addEventListener('input', () => {
      const m = HEX.exec(this.box.value.trim());
      if (!m) return;
      this.setHex(`#${m[1]!.toLowerCase()}`, false);
    });
    this.listen(this.square, 'square');
    this.listen(this.hueStrip, 'hue');
    this.draw();
  }

  /** Whether the element is part of the picker (the editor leaves it its keys). */
  owns(el: Element | null): boolean {
    return el !== null && this.el.contains(el);
  }

  /** Whether the hex box has focus (every key but Enter and Esc is typing). */
  typing(el: Element | null): boolean {
    return el === this.box;
  }

  /** A key with focus on the picker: true when it used it. */
  onKey(e: KeyboardEvent): boolean {
    const at = document.activeElement;
    if (at === this.box) {
      if (e.key === 'Enter') {
        this.pickBox();
        return true;
      }
      if (e.key === 'Escape') {
        this.box.blur();
        return true;
      }
      return false;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) this.onPick(this.hex());
      return true;
    }
    const k = e.shiftKey ? 1 : 0;
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!dx && !dy) return false;
    if (at === this.hueStrip) {
      if (!dx) return false;
      this.h = (this.h + dx * HUE_STEP[k] + 360) % 360;
      this.draw();
      return true;
    }
    this.s = clamp01(this.s + dx * STEP[k]);
    this.v = clamp01(this.v - dy * STEP[k]);
    this.draw();
    return true;
  }

  /** Shows a color (the picked one, say) without picking it. */
  setHex(hex: string, toBox = true): void {
    const m = HEX.exec(hex);
    if (!m) return;
    const n = parseInt(m[1]!, 16);
    const [h, s, v] = toHsv((n >> 16) & 255, (n >> 8) & 255, n & 255);
    // A grey keeps the hue it had, so the square doesn't jump to red.
    if (s > 0) this.h = h;
    this.s = s;
    this.v = v;
    this.draw(toBox);
  }

  private pickBox(): void {
    const m = HEX.exec(this.box.value.trim());
    if (!m) {
      this.box.setAttribute('aria-invalid', 'true');
      return;
    }
    this.box.removeAttribute('aria-invalid');
    this.setHex(`#${m[1]!.toLowerCase()}`);
    this.onPick(this.hex());
  }

  /** The color now, as `#rrggbb`. */
  private hex(): string {
    const [r, g, b] = toRgb(this.h, this.s, this.v);
    return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
  }

  private listen(canvas: HTMLCanvasElement, part: 'square' | 'hue'): void {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.dragging = part;
      canvas.setPointerCapture(e.pointerId);
      canvas.focus();
      this.dragTo(canvas, e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.dragging === part) this.dragTo(canvas, e);
    });
    const end = (e: PointerEvent): void => {
      if (this.dragging !== part) return;
      this.dragging = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (e.type === 'pointerup') this.onPick(this.hex());
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    // The pad's A (or a click with no pointer: detail 0) picks the color shown.
    canvas.addEventListener('click', (e) => {
      if (e.detail === 0) this.onPick(this.hex());
    });
  }

  private dragTo(canvas: HTMLCanvasElement, e: PointerEvent): void {
    const r = canvas.getBoundingClientRect();
    const x = clamp01((e.clientX - r.left) / Math.max(1, r.width));
    const y = clamp01((e.clientY - r.top) / Math.max(1, r.height));
    if (canvas === this.hueStrip) {
      this.h = x * 359.9;
      this.draw();
    } else {
      this.s = x;
      this.v = 1 - y;
      this.draw();
    }
  }

  /** Redraws the square in the hue, its spot, the strip and its mark, the swatch and (`toBox`) the box. */
  private draw(toBox = true): void {
    const sq = this.square.getContext('2d');
    const hue = this.hueStrip.getContext('2d');
    if (!sq || !hue) return;
    const { width: w, height: hgt } = this.square;
    const [r, g, b] = toRgb(this.h, 1, 1);
    sq.fillStyle = `rgb(${r} ${g} ${b})`;
    sq.fillRect(0, 0, w, hgt);
    const white = sq.createLinearGradient(0, 0, w, 0);
    white.addColorStop(0, '#fff');
    white.addColorStop(1, 'rgb(255 255 255 / 0)');
    sq.fillStyle = white;
    sq.fillRect(0, 0, w, hgt);
    const black = sq.createLinearGradient(0, 0, 0, hgt);
    black.addColorStop(0, 'rgb(0 0 0 / 0)');
    black.addColorStop(1, '#000');
    sq.fillStyle = black;
    sq.fillRect(0, 0, w, hgt);
    // The spot: a ring dark on light, light on dark.
    const px = this.s * (w - 1);
    const py = (1 - this.v) * (hgt - 1);
    sq.lineWidth = 2;
    sq.strokeStyle = this.v > 0.55 && this.s < 0.5 ? '#142030' : '#f4f8fc';
    sq.beginPath();
    sq.arc(px, py, 4, 0, Math.PI * 2);
    sq.stroke();
    const hw = this.hueStrip.width;
    const hh = this.hueStrip.height;
    const band = hue.createLinearGradient(0, 0, hw, 0);
    for (let i = 0; i <= 6; i++) {
      const [r, g, b] = toRgb(i * 60, 1, 1);
      band.addColorStop(i / 6, `rgb(${r} ${g} ${b})`);
    }
    hue.fillStyle = band;
    hue.fillRect(0, 0, hw, hh);
    const hx = Math.round((this.h / 360) * (hw - 1));
    hue.fillStyle = '#142030';
    hue.fillRect(hx - 2, 0, 4, hh);
    hue.fillStyle = '#f4f8fc';
    hue.fillRect(hx - 1, 0, 2, hh);
    const hex = this.hex();
    this.swatch.style.background = hex;
    if (toBox) this.box.value = hex;
    this.square.setAttribute('aria-valuetext', hex);
    this.hueStrip.setAttribute('aria-valuetext', `${Math.round(this.h)} degrees`);
  }
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** HSV (hue in degrees) to 0 to 255 RGB. */
function toRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number): number => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

/** 0 to 255 RGB to HSV (hue in degrees). */
function toHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max / 255];
}

/**
 * A design's own colors (milestone 32) as chips after the palette's, under
 * a "Your colors" label: rebuilt by `show` when the list changes.
 */
export class OwnColors {
  readonly el: HTMLElement;
  private readonly chips: HTMLElement;
  private shown = '';
  private readonly onPick: (index: number) => void;

  constructor(onPick: (index: number) => void) {
    this.onPick = onPick;
    this.el = document.createElement('div');
    this.el.className = 'own-colors';
    const head = document.createElement('span');
    head.className = 'paint-part';
    head.textContent = 'Your colors';
    this.chips = document.createElement('div');
    this.chips.className = 'editor-chips own-chips';
    this.chips.setAttribute('role', 'group');
    this.chips.setAttribute('aria-label', 'Your colors');
    this.el.append(head, this.chips);
  }

  /** Shows the colors past the palette's `first` in `colors`, the picked one pressed; hidden while there are none. */
  show(colors: readonly string[], first: number, picked: number): void {
    const key = `${colors.slice(first).join('')}:${picked}`;
    if (key === this.shown) return;
    this.shown = key;
    const chips: HTMLElement[] = [];
    for (let i = first; i < colors.length; i++) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.style.setProperty('--chip', colors[i]!);
      chip.title = colors[i]!.toUpperCase();
      chip.setAttribute('aria-label', colors[i]!.toUpperCase());
      chip.setAttribute('aria-pressed', String(i === picked));
      chip.addEventListener('click', () => this.onPick(i));
      chips.push(chip);
    }
    // Focus stays on the picked chip when the row is rebuilt under it.
    const focused = this.chips.contains(document.activeElement);
    this.chips.replaceChildren(...chips);
    if (focused) (chips[picked - first] ?? chips[0])?.focus();
    this.el.hidden = chips.length === 0;
  }
}
