import { BODY_PANEL, LEG_LEFT, LEG_RIGHT, SEAT_PANEL, SLEEVE_LEFT, SLEEVE_RIGHT, setWearArt, WEAR_SPLIT, WEAR_TRIMS, wearOffsets, wearPanels, wearSize, type WearGarment } from '../render/wearPanels.ts';
import { addColor, colorsText, dropUnused, EDIT_PALETTE, LETTERS, letterIndex, nearestIndex, readColors, runs, unruns } from './customSkis.ts';
import { CUSTOM_PATTERNS, GARMENTS, isCustomPattern, WEAR_SLOTS, type CustomPattern, type Garment, type Outfit, type StockPattern } from './outfit.ts';
import { readStored, writeStored } from './storage.ts';

// The player's own jacket and pants (milestone 23 part 2): WEAR_SLOTS
// custom slots per garment, each every square of the garment's low-poly
// body (render/wearPanels.ts lays them out) as an index into the editor
// palette (core/customSkis.ts EDIT_PALETTE, append only). Worn as the
// garment's pattern `custom-<n>`: the rig paints each face from its square
// and keeps the garment's own Locker color for the collar, cuffs, pockets,
// hood and hem trim. Saved on this computer as one entry, customWear.v1:
// { "jacket": [slot or null, ...], "pants": [...] }, a slot being its
// squares, panel after panel, as customSkis.v1's run-length letters, then
// (the pants' cuffs and pockets in their own colors) `|` and a letter per
// trim, `.` for the garment's own color; none when every trim keeps it (since
// the user asked for finer painting, each of plaid's faces is WEAR_SPLIT ×
// WEAR_SPLIT squares; a slot saved at one square a face, the first form,
// is scaled up as it's read, each square a block). With
// storage blocked or wiped the slots last the visit. Only the game's own
// code imports this module (main loads it with the custom skis, before the
// outfit), so it stays out of the chunk the pose gallery shares.

const KEY = 'customWear.v1';
const HEXES = EDIT_PALETTE.map((c) => c.hex);
const GARMENT_IDS: readonly WearGarment[] = ['jacket', 'pants'];

/** Each garment's slots: its squares, or null while never opened in the editor; and its trims' colors (-1: the garment's own; render/wearPanels.ts WEAR_TRIMS). */
const slots: Record<WearGarment, (Uint8Array | null)[]> = {
  jacket: Array.from({ length: WEAR_SLOTS }, () => null),
  pants: Array.from({ length: WEAR_SLOTS }, () => null),
};
/** Each slot's colors: the palette's, then its own picked by hex code (milestone 32); edited in place (the rig and the editor hold the list). */
const colorLists: Record<WearGarment, string[][]> = {
  jacket: Array.from({ length: WEAR_SLOTS }, () => HEXES.slice()),
  pants: Array.from({ length: WEAR_SLOTS }, () => HEXES.slice()),
};
const trims: Record<WearGarment, number[][]> = {
  jacket: Array.from({ length: WEAR_SLOTS }, () => new Array<number>(WEAR_TRIMS.jacket).fill(-1)),
  pants: Array.from({ length: WEAR_SLOTS }, () => new Array<number>(WEAR_TRIMS.pants).fill(-1)),
};

/** A slot's trims (edited in place by the editor): each a palette index, or -1 for the garment's own color. */
export function wearTrims(garment: WearGarment, slot: number): number[] {
  return trims[garment][slot]!;
}
let loaded = false;

/** A slot's colors: the palette's, then its own (milestone 32). */
export function wearColors(garment: WearGarment, slot: number): readonly string[] {
  return colorLists[garment][slot]!;
}

/**
 * The slot's index for a color picked by hex code (core/customSkis.ts
 * addColor): its own colors nothing is painted with go first when it holds
 * the most; -1 when every one is still used.
 */
export function addWearColor(garment: WearGarment, slot: number, hex: string): number {
  const colors = colorLists[garment][slot]!;
  return addColor(colors, hex, () => {
    const cells = slots[garment][slot];
    const t = trims[garment][slot]!;
    const keep = dropUnused(colors, cells ? [cells] : [], t);
    for (let i = 0; i < t.length; i++) if (t[i]! >= 0) t[i] = keep[t[i]!]!;
  });
}

/** Puts back a slot's own colors (the editor's Undo). */
export function setWearColors(garment: WearGarment, slot: number, own: readonly string[]): void {
  const colors = colorLists[garment][slot]!;
  colors.length = HEXES.length;
  colors.push(...own);
}

/** Sets a slot's colors to a read list (the palette, then its own). */
function putColors(garment: WearGarment, slot: number, read: readonly string[]): void {
  const colors = colorLists[garment][slot]!;
  colors.length = 0;
  colors.push(...read);
}

/** The pattern id a slot is worn as. */
export function wearPattern(slot: number): CustomPattern {
  return CUSTOM_PATTERNS[slot]!;
}

/** The slot a custom pattern names, or -1. */
export function wearSlot(pattern: string): number {
  return (CUSTOM_PATTERNS as readonly string[]).indexOf(pattern);
}

/** A slot's squares (edited in place by the editor), or null while it has never been opened. */
export function wearCells(garment: WearGarment, slot: number): Uint8Array | null {
  return slots[garment][slot] ?? null;
}

/** Makes the slot (blank in `fill`) if it has never been opened, and shows it to the rig. */
function slotCells(garment: WearGarment, slot: number, fill: number): Uint8Array {
  let cells = slots[garment][slot];
  if (!cells) {
    cells = new Uint8Array(wearSize(garment)).fill(fill);
    slots[garment][slot] = cells;
    setWearArt(garment, wearPattern(slot), { cells, colors: colorLists[garment][slot]!, trims: trims[garment][slot]! });
  }
  return cells;
}

/**
 * The slot's squares for the editor: made on first use from what the
 * garment wears now (its stock pattern in its two colors, or a copy of the
 * painted slot it wears).
 */
export function openWear(garment: WearGarment, slot: number, o: Outfit): Uint8Array {
  if (slots[garment][slot]) return slots[garment][slot]!;
  const g = GARMENTS.find((x) => x.id === garment)!;
  const worn = o[g.pattern];
  const cells = slotCells(garment, slot, nearestIndex(o[garment]));
  const from = isCustomPattern(worn) ? wearCells(garment, wearSlot(worn)) : null;
  if (from && from !== cells) {
    putColors(garment, slot, colorLists[garment][wearSlot(worn)]!);
    cells.set(from);
  }
  else fillStock(garment, slot, isCustomPattern(worn) ? 'plain' : worn, o[garment], o[g.accent]);
  return cells;
}

/**
 * Paints the slot with a stock pattern in two colors, as near as plaid's
 * faces go (each a WEAR_SPLIT block of squares, so the rules below count in
 * faces): stripes are a band round the lower chest and the belly and round
 * each upper sleeve, and two columns down the outside of each leg; blocks
 * the chest's top row and the upper sleeves, and the pants from the knee
 * down; plaid an even check of every other column and row, darker where
 * they cross (as the 3D plaid).
 */
export function fillStock(garment: WearGarment, slot: number, pattern: StockPattern, baseHex: string, accentHex: string): void {
  const cells = slotCells(garment, slot, 0);
  const base = nearestIndex(baseHex);
  const accent = nearestIndex(accentHex);
  const dark = nearestIndex(darkHex(baseHex, accentHex));
  const panels = wearPanels(garment);
  const at = wearOffsets(garment);
  panels.forEach((p, panel) => {
    for (let r = 0; r < p.rows; r++) {
      for (let c = 0; c < p.cols; c++) {
        const fr = Math.floor(r / WEAR_SPLIT);
        const fc = Math.floor(c / WEAR_SPLIT);
        let color = base;
        if (pattern === 'plaid') {
          const across = fc % 2 === 0;
          const down = fr % 2 === 0;
          color = across && down ? dark : across || down ? accent : base;
        } else if (pattern !== 'plain' && stockAccent(garment, pattern, panel, fr, fc)) color = accent;
        cells[at[panel]! + r * p.cols + c] = color;
      }
    }
  });
}

/** Whether stripes or blocks put the second color on this face (r, c in plaid's faces, not squares). */
function stockAccent(garment: WearGarment, pattern: 'stripes' | 'blocks', panel: number, r: number, c: number): boolean {
  const sleeve = panel === SLEEVE_LEFT || panel === SLEEVE_RIGHT;
  if (garment === 'jacket') {
    if (pattern === 'stripes') return panel === BODY_PANEL ? r === 1 || r === 3 : r === 1;
    return panel === BODY_PANEL ? r === 0 : sleeve && r < 3;
  }
  if (pattern === 'blocks') return (panel === LEG_LEFT || panel === LEG_RIGHT) && r >= 5;
  // Stripes down the outside of each leg and the seat's sides: the two columns either side of the skier's right (left on the left leg).
  if (panel === LEG_LEFT) return c === 8 || c === 9;
  if (panel === LEG_RIGHT || panel === SEAT_PANEL) return c === 2 || c === 3 || (panel === SEAT_PANEL && (c === 8 || c === 9));
  return false;
}

/** Plaid's darker crossing of two colors, as the rig mixes it (halfway, at 55%). */
function darkHex(a: string, b: string): string {
  const va = parseInt(a.slice(1), 16);
  const vb = parseInt(b.slice(1), 16);
  const ch = (s: number): string => Math.round(((((va >> s) & 255) + ((vb >> s) & 255)) / 2) * 0.55).toString(16).padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** The outfit as worn: a custom pattern whose slot was never painted is plain (an online look's, say). */
export function wornOutfit(o: Outfit): Outfit {
  let out = o;
  for (const g of GARMENTS) {
    const p = o[g.pattern];
    if (isCustomPattern(p) && !wearCells(g.id, wearSlot(p))) out = { ...out, [g.pattern]: 'plain' };
  }
  return out;
}

/** Reads the saved slots once (later calls do nothing); anything unreadable leaves that slot never opened. */
export function loadCustomWear(): void {
  if (loaded) return;
  loaded = true;
  readSlots(readStored(KEY), false);
}

/** Writes every slot (if storage works; if not, they last the visit). */
export function saveCustomWear(): void {
  writeStored(KEY, JSON.stringify(wearJson()));
}

/** Every slot as saved (customWear.v1's object): an online look carries it in its `skis` text as `wear`. */
export function wearJson(): Record<Garment, (string | null)[]> {
  const text = (g: WearGarment): (string | null)[] => slots[g].map((c, slot) => (c ? slotString(g, slot, c) : null));
  return { jacket: text('jacket'), pants: text('pants') };
}

/**
 * Replaces every slot with an online look's (its `skis` text, read for
 * `wear`) and saves them. A look saved before milestone 23 part 2 has none
 * and leaves this computer's garments as they are; a slot it leaves empty or
 * can't read goes back to never opened. The rig repaints from the new squares
 * once the caller sets the outfit again.
 */
export function setWearText(skisText: string): void {
  if (readSlots(skisText, true)) saveCustomWear();
}

/** How many garment slots an online look's `skis` text has painted. */
export function paintedWear(skisText: string): number {
  const wear = wearOf(skisText);
  if (!wear) return 0;
  return GARMENT_IDS.reduce((n, g) => n + (Array.isArray(wear[g]) ? (wear[g] as unknown[]).filter((s) => typeof s === 'string').length : 0), 0);
}

/** Wipes a slot back to never opened (milestone 32: the Locker's Delete) and saves; the caller moves the outfit off it if it was worn. */
export function deleteWearSlot(garment: WearGarment, slot: number): void {
  slots[garment][slot] = null;
  trims[garment][slot]!.fill(-1);
  putColors(garment, slot, HEXES);
  setWearArt(garment, wearPattern(slot), null);
  saveCustomWear();
}

/** One slot's saved text (the marketplace shares it, milestone 24), or null while it has never been opened. */
export function wearSlotText(garment: WearGarment, slot: number): string | null {
  const cells = slots[garment][slot];
  return cells ? slotString(garment, slot, cells) : null;
}

/**
 * A slot as saved: its squares' run-length letters, then `|` and the trims
 * (none when every trim keeps the garment's color), and since milestone 32,
 * when it has colors of its own, `|` and them as hex codes (the trims' part
 * then may be empty: "…||#ff3366").
 */
function slotString(garment: WearGarment, slot: number, cells: Uint8Array): string {
  const t = trimText(trims[garment][slot]!);
  const own = colorsText(colorLists[garment][slot]!, '|');
  return runs(cells) + (own ? (t || '|') + own : t);
}

/** A slot's squares, trims and colors read from saved text, or null if it can't be read. */
function readWear(garment: WearGarment, text: string): { cells: Uint8Array; trims: number[]; colors: string[] } | null {
  const [squares, trimPart, colorPart, extra] = text.split('|');
  const colors = extra === undefined ? readColors(colorPart) : null;
  if (!colors) return null;
  const n = colors.length;
  const cells = unruns(squares ?? '', wearSize(garment), n) ?? scaleUp(garment, unruns(squares ?? '', wearSize(garment) / (WEAR_SPLIT * WEAR_SPLIT), n));
  if (!cells) return null;
  return { cells, trims: Array.from({ length: WEAR_TRIMS[garment] }, (_, i) => letterIndex(trimPart?.[i], n)), colors };
}

/** A slot's saved text read: its squares, its trims' colors and its colors (the palette, then its own), or null if it can't be read (the first form scaled up). */
export function wearFromText(garment: WearGarment, text: string): { cells: Uint8Array; trims: number[]; colors: string[] } | null {
  return readWear(garment, text);
}

/** Paints one slot from saved text and saves; false (nothing changed) if it can't be read. The caller rebuilds the garment. */
export function setWearSlotText(garment: WearGarment, slot: number, text: string): boolean {
  const read = wearFromText(garment, text);
  if (!read) return false;
  putColors(garment, slot, read.colors);
  slotCells(garment, slot, 0).set(read.cells);
  const t = trims[garment][slot]!;
  for (let i = 0; i < t.length; i++) t[i] = read.trims[i]!;
  saveCustomWear();
  return true;
}

/** Reads customWear.v1's object (or a look's `wear` in it, `inLook`) into the slots: false when there was none to read. */
function readSlots(text: string | null, inLook: boolean): boolean {
  const saved = inLook ? wearOf(text) : objectOf(parse(text));
  if (!saved) return false;
  for (const garment of GARMENT_IDS) {
    const list = saved[garment];
    for (let slot = 0; slot < WEAR_SLOTS; slot++) {
      const entry = Array.isArray(list) ? (list[slot] as unknown) : null;
      const read = typeof entry === 'string' ? readWear(garment, entry) : null;
      const t = trims[garment][slot]!;
      t.fill(-1);
      if (read) {
        putColors(garment, slot, read.colors);
        slotCells(garment, slot, 0).set(read.cells);
        for (let i = 0; i < t.length; i++) t[i] = read.trims[i]!;
      } else if (inLook || entry !== undefined) {
        slots[garment][slot] = null;
        putColors(garment, slot, HEXES);
        setWearArt(garment, wearPattern(slot), null);
      }
    }
  }
  return true;
}

/** The trims' part of a saved slot: `|` and a letter each (`.` for the garment's own color), or nothing when every trim keeps the garment's. */
function trimText(t: readonly number[]): string {
  return t.some((i) => i >= 0) ? `|${t.map((i) => (i >= 0 ? LETTERS[i]! : '.')).join('')}` : '';
}

/** A slot saved at one square a face (the first form) as today's squares: each one a WEAR_SPLIT × WEAR_SPLIT block. */
function scaleUp(garment: WearGarment, coarse: Uint8Array | null): Uint8Array | null {
  if (!coarse) return null;
  const cells = new Uint8Array(wearSize(garment));
  const at = wearOffsets(garment);
  let k = 0;
  wearPanels(garment).forEach((p, i) => {
    const cols = p.cols / WEAR_SPLIT;
    for (let r = 0; r < p.rows / WEAR_SPLIT; r++) {
      for (let c = 0; c < cols; c++, k++) {
        for (let j = 0; j < WEAR_SPLIT; j++) for (let x = 0; x < WEAR_SPLIT; x++) cells[at[i]! + (r * WEAR_SPLIT + j) * p.cols + c * WEAR_SPLIT + x] = coarse[k]!;
      }
    }
  });
  return cells;
}

function wearOf(skisText: string | null): Record<string, unknown> | null {
  return objectOf(objectOf(parse(skisText))?.wear);
}

function parse(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function objectOf(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
