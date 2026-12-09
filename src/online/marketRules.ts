// What the marketplace (milestone 24) accepts, shared by the game
// (src/online/, src/ui/marketGlue.ts) and the Worker (worker/src/), so the
// two can't drift apart. No DOM and no imports: the Worker bundles this file
// as it is.
//
// An item's `data` is a slot in the game's own save formats: a ski pair or a
// board as one customSkis.v1 / customBoards.v1 slot string, a jacket or
// pants as one customWear.v1 slot string, a whole outfit as JSON
// { outfit: outfit.v1's object, jacket, pants, skis, board } where each of
// the four is the slot it wears (null when that part isn't custom).
//
// The grid sizes below copy core/skis.ts, core/boards.ts and
// render/wearPanels.ts (this file can't import them: see ARCHITECTURE.md's
// chunk splitting); main checks them against the real ones in dev builds.

export const MARKET_KINDS = ['outfit', 'jacket', 'pants', 'skis', 'board'] as const;
export type MarketKind = (typeof MARKET_KINDS)[number];

export function isMarketKind(v: unknown): v is MarketKind {
  return typeof v === 'string' && (MARKET_KINDS as readonly string[]).includes(v);
}

/** Each kind's data, at most this many characters (just above the largest legal save). */
export const DATA_MAX: Record<MarketKind, number> = { outfit: 12000, jacket: 1200, pants: 1200, skis: 6000, board: 1200 };

/** Ski types' grids: rows along one ski, columns across one ski (a slot paints the pair). */
export const SKI_GRIDS: Readonly<Record<string, readonly [number, number]>> = { park: [64, 8], big: [120, 12], carving: [64, 8] };
/** Board types' grids: one board. */
export const BOARD_GRIDS: Readonly<Record<string, readonly [number, number]>> = { park: [40, 12], freeride: [42, 12], carving: [40, 12] };
/** A garment's squares, and how many trims (cuffs, pockets) it can color. */
export const WEAR_SQUARES: Readonly<Record<'jacket' | 'pants', number>> = { jacket: 1056, pants: 1056 };
/** Milestone 37 gave the jacket its two (a Worker deployed before then refuses a jacket that colors them). */
export const WEAR_TRIM_COUNT: Readonly<Record<'jacket' | 'pants', number>> = { jacket: 2, pants: 2 };
/** core/customSkis.ts EDIT_PALETTE's length: the letters a slot may use. */
export const PALETTE_SIZE = 32;
/**
 * core/customSkis.ts OWN_COLORS (milestone 32): the hex colors a slot may
 * add after the palette, saved after its last separator as six hex digits
 * each (lower case); each adds a letter after PALETTE_SIZE's.
 */
export const OWN_MAX = 8;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** A title: 3 to 24 characters of these (and the name's word filter, applied by the caller). */
export const TITLE_MIN = 3;
export const TITLE_MAX = 24;
export const TITLE_FORMAT = /^[A-Za-z0-9 _'!.-]+$/;

/** Items a browse page holds. */
export const PAGE_SIZE = 12;
/** Reports that hide an item, and how many one address may make a day. */
export const REPORTS_HIDE = 5;
export const REPORTS_PER_ADDRESS = 2;
/** A hidden item nobody removed comes back (its reports cleared) after this long. */
export const HIDDEN_DAYS = 7;
/**
 * Milestone 31: the times reports may hide an item before it stays hidden
 * for good. The first hide comes back after HIDDEN_DAYS; the second stays
 * (the developer can still bring it back or remove it). Items hidden before
 * milestone 31 start with no strikes.
 */
export const STRIKES_KEPT = 2;
/**
 * Milestone 31: a design's creator can delete it while it has fewer uses
 * than this. "Creator" is the board name it was shared under (Case's
 * choice: every design carries its author's name), so anyone who types
 * that name can delete it too, the same way anyone can post under it.
 */
export const OWNER_DELETE_UNDER = 3;
/**
 * Uploads a day (UTC) per board name and per network address (a classroom
 * shares one). The developer's shares (sent with the dev code) don't count,
 * and one its creator deletes the same day is given back (2026-11-30).
 */
export const UPLOADS_PER_NAME = 10;
export const UPLOADS_PER_ADDRESS = 100;
/** Search: a word's start, 2 to 12 characters. */
export const WORD_MIN = 2;
export const WORD_MAX = 12;
const WORDS_MAX = 80;

/** A title tidied the way the game shows it: spaces squeezed, trimmed. */
export function tidyTitle(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Why a title (already tidied) can't be used, past the word filter: null when fine. */
export function titleProblem(title: string): 'short' | 'long' | 'chars' | null {
  if (title.length < TITLE_MIN) return 'short';
  if (title.length > TITLE_MAX) return 'long';
  if (!TITLE_FORMAT.test(title)) return 'chars';
  return null;
}

/** What a search box's text looks for: its first word's start, lower case (2 to 12 letters or digits), or '' for none. */
export function searchWord(text: string): string {
  const w = text.toLowerCase().split(/[^a-z0-9]+/).find((s) => s.length > 0) ?? '';
  return w.length >= WORD_MIN ? w.slice(0, WORD_MAX) : '';
}

/** The words stored with an item for search: every start (2 to 12 characters) of each word of its title and board name. */
export function searchWords(title: string, name: string): string[] {
  const out = new Set<string>();
  for (const w of `${title} ${name}`.toLowerCase().split(/[^a-z0-9]+/)) {
    for (let n = WORD_MIN; n <= Math.min(w.length, WORD_MAX); n++) out.add(w.slice(0, n));
  }
  return [...out].slice(0, WORDS_MAX);
}

/** How many cells run-length text (customSkis.v1's: "12A" twelve of color 0) holds, or -1 if it isn't that form. */
function runCount(text: string, size: number): number {
  let n = 0;
  let k = 0;
  while (k < text.length) {
    let run = 0;
    let digits = 0;
    while (k < text.length && text[k]! >= '0' && text[k]! <= '9') {
      run = run * 10 + Number(text[k++]);
      if (++digits > 5) return -1;
    }
    const color = LETTERS.indexOf(text[k++] ?? '');
    if (color < 0 || color >= size || (digits > 0 && run < 2)) return -1;
    n += Math.max(1, run);
  }
  return n;
}

function letterOk(ch: string | undefined, size: number): boolean {
  const i = ch === undefined ? -1 : LETTERS.indexOf(ch);
  return i >= 0 && i < size;
}

/** How many letters a slot may use with its own colors' text (`undefined`: none), or -1 if that text isn't 1 to OWN_MAX six-digit hex codes. */
function paletteSize(own: string | undefined): number {
  if (own === undefined) return PALETTE_SIZE;
  if (own.length === 0 || own.length % 6 !== 0 || own.length / 6 > OWN_MAX || !/^[0-9a-f]+$/.test(own)) return -1;
  return PALETTE_SIZE + own.length / 6;
}

/**
 * Whether `text` is one slot of that kind in the game's save format: a ski
 * pair (`type` a ski type) or a board (`type` a board type) as customSkis.v1
 * writes a slot, a jacket or pants as customWear.v1 does (today's squares).
 */
export function slotOk(kind: 'skis' | 'board' | 'jacket' | 'pants', type: string, text: string): boolean {
  if (typeof text !== 'string' || text.length > DATA_MAX[kind]) return false;
  if (kind === 'jacket' || kind === 'pants') {
    // The squares, then `|` and the trims (pants; the jacket's too since milestone 37), then (milestone 32) `|` and the slot's own colors (the trims' part empty when they keep the garment's).
    const [cells, trims, own, extra] = text.split('|');
    const size = paletteSize(own);
    if (extra !== undefined || size < 0 || runCount(cells ?? '', size) !== WEAR_SQUARES[kind]) return false;
    if (trims === undefined || (trims === '' && own !== undefined)) return true;
    const n = WEAR_TRIM_COUNT[kind];
    return n > 0 && trims.length === n && [...trims].every((c) => c === '.' || letterOk(c, size)) && [...trims].some((c) => c !== '.');
  }
  const grid = kind === 'skis' ? SKI_GRIDS[type] : BOARD_GRIDS[type];
  if (!grid || !Object.prototype.hasOwnProperty.call(kind === 'skis' ? SKI_GRIDS : BOARD_GRIDS, type)) return false;
  const cells = grid[0] * grid[1] * (kind === 'skis' ? 2 : 1);
  const link = text[1];
  if (link !== '~' && (kind === 'board' || link !== '=')) return false;
  // The top sheets, the bases and (milestone 32) the slot's own colors.
  const [top, base, own, extra] = text.slice(2).split('/');
  const size = paletteSize(own);
  return extra === undefined && size > 0 && letterOk(text[0], size) && runCount(top ?? '', size) === cells && runCount(base ?? '', size) === cells;
}

/** Fixed sizes of a carved ski's shape (core/skis.ts SHAPE_STATIONS, SHAPE_ACROSS; main checks them in dev builds): milestone 42's, four times finer than 39's. */
export const SHAPE_STATIONS = 257;
export const SHAPE_ACROSS = 33;
/** A shape's text, at most this many characters (every station and point different is under it: 2 + 257 + 257 + 66 + 66 + 5 + 4 separators = 657). */
export const SHAPE_MAX = 700;
/** Milestone 39's shapes (still taken, from games from before 42): 65 stations, 9 points, at most 400 characters. */
const SHAPE_V1 = { stations: 65, across: 9, max: 400 };

/** runCount for values written as two letters each (a shape's end cuts since milestone 42), or -1. */
function pairCount(text: string): number {
  let n = 0;
  let k = 0;
  while (k < text.length) {
    let run = 0;
    let digits = 0;
    while (k < text.length && text[k]! >= '0' && text[k]! <= '9') {
      run = run * 10 + Number(text[k++]);
      if (++digits > 5) return -1;
    }
    if (!letterOk(text[k++], LETTERS.length) || !letterOk(text[k++], LETTERS.length) || (digits > 0 && run < 2)) return -1;
    n += Math.max(1, run);
  }
  return n;
}

/**
 * Whether `text` is a carved ski's shape as core/customSkis.ts shapeText
 * writes it: since milestone 42 `+`, then `=` or `~`, the inside edge's
 * depths, the outside edge's (empty after `=`), run by run in letters, the
 * tip's and the tail's cuts, run by run in letter pairs, and five letters
 * (four rocker steps and the camber), split by `/`; or milestone 39's form
 * (no `+`, 65 and 9 values, single letters, four rocker letters). The game
 * brings the numbers within the ski type's limits when it reads one.
 */
export function shapeOk(text: unknown): boolean {
  if (typeof text !== 'string') return false;
  const v2 = text[0] === '+';
  const body = v2 ? text.slice(1) : text;
  if (text.length > (v2 ? SHAPE_MAX : SHAPE_V1.max) || (body[0] !== '=' && body[0] !== '~')) return false;
  const [inside, outside, tip, tail, steps, extra] = body.slice(1).split('/');
  const n = LETTERS.length;
  const stations = v2 ? SHAPE_STATIONS : SHAPE_V1.stations;
  const across = v2 ? SHAPE_ACROSS : SHAPE_V1.across;
  const ends = (t: string | undefined): boolean => (v2 ? pairCount(t ?? '') : runCount(t ?? '', n)) === across;
  return (
    extra === undefined &&
    runCount(inside ?? '', n) === stations &&
    (body[0] === '=' ? outside === '' : runCount(outside ?? '', n) === stations) &&
    ends(tip) &&
    ends(tail) &&
    steps !== undefined &&
    steps.length === (v2 ? 5 : 4) &&
    [...steps].every((c) => letterOk(c, n))
  );
}

/** An outfit item's data, read: null when it isn't one. */
export interface OutfitData {
  outfit: Record<string, string | boolean>;
  jacket: string | null;
  pants: string | null;
  skis: string | null;
  board: string | null;
}

/**
 * Reads and checks an outfit item's data: outfit.v1's object (short string
 * and boolean values only), and each custom slot it carries in its own
 * format (the skis' on the outfit's ski type, the board's on its board type).
 */
export function readOutfitData(text: string): OutfitData | null {
  if (typeof text !== 'string' || text.length > DATA_MAX.outfit) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = v as Record<string, unknown>;
  const keys = Object.keys(d);
  if (keys.some((k) => !['outfit', 'jacket', 'pants', 'skis', 'board'].includes(k))) return null;
  const o = d.outfit;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const entries = Object.entries(o as Record<string, unknown>);
  if (entries.length > 40) return null;
  for (const [k, val] of entries) {
    if (k.length > 24 || !/^[A-Za-z]+$/.test(k)) return null;
    if (typeof val === 'boolean') continue;
    if (typeof val !== 'string' || val.length > 40 || !/^[A-Za-z0-9#_-]*$/.test(val)) return null;
  }
  const outfit = o as Record<string, string | boolean>;
  const slot = (key: 'jacket' | 'pants' | 'skis' | 'board', type: string): string | null | undefined => {
    const s = d[key];
    if (s === undefined || s === null) return null;
    return typeof s === 'string' && slotOk(key, type, s) ? s : undefined;
  };
  const jacket = slot('jacket', '');
  const pants = slot('pants', '');
  const skis = slot('skis', String(outfit.ski ?? ''));
  const board = slot('board', String(outfit.board ?? ''));
  if (jacket === undefined || pants === undefined || skis === undefined || board === undefined) return null;
  return { outfit, jacket, pants, skis, board };
}

/** Whether an item's kind, type and data go together. */
export function dataOk(kind: MarketKind, type: string, data: string): boolean {
  if (typeof data !== 'string' || data.length > DATA_MAX[kind]) return false;
  if (kind === 'outfit') return type === '' && readOutfitData(data) !== null;
  if (kind === 'jacket' || kind === 'pants') return type === '' && slotOk(kind, '', data);
  return slotOk(kind, type, data);
}

/** The UTC day a time falls on, as a number (days since 1970). */
export function dayOf(ms: number): number {
  return Math.floor(ms / 86_400_000);
}
