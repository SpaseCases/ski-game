import { BOARD_TYPES, boardGraphic, type BoardId } from './boards.ts';
import { SKI_TYPES, skiGraphic, type SkiId } from './skis.ts';
import { readStored, writeStored } from './storage.ts';

// The skier's look, picked in the Locker: a color for each part from one
// shared palette, the headwear, a pattern for the jacket and the pants (in a
// second palette color), the skis (type and graphic, see core/skis.ts),
// whether the skier carries poles, and since milestone 22 part 2 whether
// they ride skis or a snowboard, regular or goofy, and the board (type and
// graphic, core/boards.ts), and since milestone 37 an avalanche pack (on or
// off, in two colors) and the generated prints Camo and So Faded (render/camo.ts). Saved locally as one versioned JSON entry; anything
// missing, unknown or unreadable falls back to the default, so a wiped or
// blocked storage just means today's look.

/** One shared palette for every part, ordered for the swatch strip: neutrals, then round the color wheel. */
export const PALETTE: readonly { readonly name: string; readonly hex: string }[] = [
  { name: 'Coal', hex: '#2c3037' },
  { name: 'Slate', hex: '#3a3f47' },
  { name: 'Steel', hex: '#4d525b' },
  { name: 'Fog', hex: '#98a2ad' },
  { name: 'Chalk', hex: '#ece8de' },
  { name: 'Sand', hex: '#c8b07e' },
  { name: 'Rust', hex: '#a24a2a' },
  { name: 'Tangerine', hex: '#ff7a1a' },
  { name: 'Lemon', hex: '#f1c93b' },
  { name: 'Lime', hex: '#b8e330' },
  { name: 'Olive', hex: '#677a52' },
  { name: 'Pine', hex: '#2f5a45' },
  { name: 'Teal', hex: '#23898a' },
  { name: 'Glacier', hex: '#8cc9e0' },
  { name: 'Cobalt', hex: '#2f7fe0' },
  { name: 'Navy', hex: '#22395e' },
  { name: 'Plum', hex: '#6a3b74' },
  { name: 'Lilac', hex: '#b3a2dc' },
  { name: 'Bubblegum', hex: '#e2497b' },
  { name: 'Cherry', hex: '#d33a3f' },
];

export type Headwear = 'helmet' | 'fullface' | 'beanie' | 'cap' | 'bucket' | 'hood' | 'santa' | 'pumpkin' | 'holiday';
export const HEADWEAR: readonly { readonly id: Headwear; readonly name: string }[] = [
  { id: 'helmet', name: 'Helmet' },
  { id: 'fullface', name: 'Full-face' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'cap', name: 'Cap' },
  { id: 'bucket', name: 'Bucket hat' },
  { id: 'hood', name: 'Hood up' },
  { id: 'santa', name: 'Santa hat' },
  { id: 'pumpkin', name: "Jack-o'-lantern" },
  // The 2026 holiday gift (core/gifts.ts): a red, white and green knit beanie. Append only (a look's headwear digit).
  { id: 'holiday', name: 'Holiday beanie' },
];

/** A garment's stock pattern, painted in its second color. */
export type StockPattern = 'plain' | 'stripes' | 'blocks' | 'plaid' | 'camo' | 'faded' | 'sweater';
/** A garment painted square by square (milestone 23 part 2): its custom slot, core/customWear.ts. */
export type CustomPattern = `custom-${number}`;
export type Pattern = StockPattern | CustomPattern;
export const PATTERNS: readonly { readonly id: StockPattern; readonly name: string }[] = [
  { id: 'plain', name: 'Plain' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'blocks', name: 'Blocks' },
  { id: 'plaid', name: 'Plaid' },
  // Milestone 37: a woodland camo in the garment's two colors, and So Faded (a
  // blurred brown camo with tan streaks, in its own fixed browns: Case's jacket).
  { id: 'camo', name: 'Camo' },
  { id: 'faded', name: 'So Faded' },
  // The 2026 holiday gift (core/gifts.ts): an ugly Christmas sweater in its own red, white and green.
  { id: 'sweater', name: 'Holiday sweater' },
];
/**
 * The developer's prints (Case, 2026-11-29): Camo and So Faded show in the
 * Locker and the garment editor's Start from only with the dev unlock, so
 * he can paint a slot from them and share it on the marketplace. A rider
 * already wearing one (the developer, in a lobby) is still drawn in it.
 */
export function devPattern(p: Pattern): boolean {
  return p === 'camo' || p === 'faded';
}
/** Patterns that keep their own colors: the garment's Locker colors don't show on them. */
export function ownColors(p: Pattern): boolean {
  return p === 'faded' || p === 'sweater';
}
/** Custom slots per garment: the patterns custom-1 to custom-3, after the stock ones (an online look's digits 4 to 6). */
export const WEAR_SLOTS = 3;
export const CUSTOM_PATTERNS: readonly CustomPattern[] = Array.from({ length: WEAR_SLOTS }, (_, i) => `custom-${i + 1}` as const);
export function isCustomPattern(p: string): p is CustomPattern {
  return (CUSTOM_PATTERNS as readonly string[]).includes(p);
}
/**
 * The patterns in an online look's order (online/look.ts): the first four
 * stock ones (digits 0 to 3), the custom slots (4 to 6), then the stock ones
 * milestone 37 added (7 on). Append only: an older game reads a digit it
 * doesn't know as plain.
 */
export const LOOK_PATTERNS: readonly Pattern[] = ['plain', 'stripes', 'blocks', 'plaid', ...CUSTOM_PATTERNS, 'camo', 'faded', 'sweater'];

/** The garments that take a pattern, and the outfit keys of their pattern and second color. */
export const GARMENTS = [
  { id: 'jacket', name: 'Jacket', pattern: 'jacketPattern', accent: 'jacketAccent' },
  { id: 'pants', name: 'Pants', pattern: 'pantsPattern', accent: 'pantsAccent' },
] as const;
export type Garment = (typeof GARMENTS)[number]['id'];

/** The parts with a color, in the Locker's order. */
export type ColorPart = 'helmet' | 'goggleFrame' | 'goggleLens' | 'goggleStrap' | 'gaiter' | 'jacket' | 'pants' | 'boots' | 'mittens';
export const COLOR_PARTS: readonly { readonly id: ColorPart; readonly name: string }[] = [
  { id: 'helmet', name: 'Helmet / hat' },
  { id: 'goggleFrame', name: 'Goggle frame' },
  { id: 'goggleLens', name: 'Goggle lens' },
  { id: 'goggleStrap', name: 'Goggle strap' },
  { id: 'gaiter', name: 'Neck gaiter' },
  { id: 'jacket', name: 'Jacket' },
  { id: 'pants', name: 'Pants' },
  { id: 'boots', name: 'Boots' },
  { id: 'mittens', name: 'Mittens' },
];

export type Outfit = Record<ColorPart, string> & {
  headwear: Headwear;
  jacketPattern: Pattern;
  jacketAccent: string;
  pantsPattern: Pattern;
  pantsAccent: string;
  ski: SkiId;
  skiGraphic: string;
  poles: boolean;
  /** Skis or a snowboard (milestone 22 part 2; an older save rides skis). */
  ride: Ride;
  /** On a board: left foot forward (regular) or right (goofy). */
  stance: Stance;
  board: BoardId;
  boardGraphic: string;
  /** Milestone 37: an avalanche airbag pack on the back, in a main and a second color (an older save wears none). */
  pack: boolean;
  packColor: string;
  packAccent: string;
  /** Milestone 41: the ski and snowboard bindings' color, '' for the stock dark ones (an older save). */
  bindings: string;
};

export type Ride = 'skis' | 'board';
export type Stance = 'regular' | 'goofy';

/** Today's look: matte black helmet, goggles and neck gaiter with a smoke lens, a plain charcoal shell, plain olive pants, gray boots and mittens, on park skis with lime tips, with poles. */
export const DEFAULT_OUTFIT: Readonly<Outfit> = {
  helmet: '#2c3037',
  goggleFrame: '#2c3037',
  goggleLens: '#4d525b',
  goggleStrap: '#2c3037',
  gaiter: '#2c3037',
  jacket: '#2c3037',
  pants: '#677a52',
  boots: '#4d525b',
  mittens: '#3a3f47',
  headwear: 'helmet',
  jacketPattern: 'plain',
  jacketAccent: '#ece8de',
  pantsPattern: 'plain',
  pantsAccent: '#ece8de',
  ski: 'park',
  skiGraphic: 'park-lime',
  poles: true,
  ride: 'skis',
  stance: 'regular',
  board: 'park',
  boardGraphic: 'board-park-stripes',
  pack: false,
  packColor: '#d33a3f',
  packAccent: '#2c3037',
  bindings: '',
};
/** The pack's two colors, in the Locker's order (milestone 37). */
export type PackPart = 'packColor' | 'packAccent';
export const PACK_PARTS: readonly { readonly id: PackPart; readonly name: string }[] = [
  { id: 'packColor', name: 'Pack' },
  { id: 'packAccent', name: 'Pack second color' },
];

const KEY = 'outfit.v1';

export function colorName(hex: string): string {
  return PALETTE.find((c) => c.hex === hex)?.name ?? hex;
}

/** A palette color that stands out on `hex`: Chalk on a dark color, Coal on a light one. */
export function contrastColor(hex: string): string {
  const v = parseInt(hex.slice(1), 16);
  const lum = 0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255);
  return lum < 128 ? '#ece8de' : '#2c3037';
}

/**
 * The saved outfit, or the default for anything not saved (or not a palette
 * color). A saved custom ski or board graphic is found only once the slots
 * are read: the game calls core/customSkis.ts loadCustomSkis first (this
 * module doesn't import it, so the pose gallery's shared chunk stays small).
 */
export function loadOutfit(): Outfit {
  return outfitFrom(readStored(KEY));
}

/** An outfit from saved JSON (this computer's, or an online look): the default for anything missing or not a palette color. */
export function outfitFrom(json: string | null): Outfit {
  const out: Outfit = { ...DEFAULT_OUTFIT };
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = json ? JSON.parse(json) : null;
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>;
  } catch {
    // Corrupt entry: keep the defaults.
  }
  for (const { id } of COLOR_PARTS) {
    const v = saved[id];
    if (typeof v === 'string' && PALETTE.some((c) => c.hex === v)) out[id] = v;
  }
  const hw = saved.headwear;
  if (HEADWEAR.some((h) => h.id === hw)) out.headwear = hw as Headwear;
  for (const g of GARMENTS) {
    const pattern = saved[g.pattern];
    if (PATTERNS.some((p) => p.id === pattern) || (typeof pattern === 'string' && isCustomPattern(pattern))) out[g.pattern] = pattern as Pattern;
    const accent = saved[g.accent];
    out[g.accent] = typeof accent === 'string' && PALETTE.some((c) => c.hex === accent) ? accent : contrastColor(out[g.id]);
  }
  if (typeof saved.poles === 'boolean') out.poles = saved.poles;
  // Milestone 37's pack: missing (an older save) means none, in the default colors.
  if (typeof saved.pack === 'boolean') out.pack = saved.pack;
  for (const { id } of PACK_PARTS) {
    const v = saved[id];
    if (typeof v === 'string' && PALETTE.some((c) => c.hex === v)) out[id] = v;
  }
  // Milestone 41's bindings color: missing, '' or unknown keeps the stock ones.
  if (PALETTE.some((c) => c.hex === saved.bindings)) out.bindings = saved.bindings as string;
  const ski = SKI_TYPES.find((s) => s.id === saved.ski);
  if (ski) {
    out.ski = ski.id;
    out.skiGraphic = skiGraphic(ski.id, typeof saved.skiGraphic === 'string' ? saved.skiGraphic : '').id;
  }
  // Milestone 22 part 2's fields: missing (an older save) means skis, regular, the park board.
  if (saved.ride === 'skis' || saved.ride === 'board') out.ride = saved.ride;
  if (saved.stance === 'regular' || saved.stance === 'goofy') out.stance = saved.stance;
  const board = BOARD_TYPES.find((b) => b.id === saved.board);
  if (board) {
    out.board = board.id;
    out.boardGraphic = boardGraphic(board.id, typeof saved.boardGraphic === 'string' ? saved.boardGraphic : '').id;
  }
  return out;
}

export function saveOutfit(o: Outfit): void {
  writeStored(KEY, JSON.stringify(o));
}
