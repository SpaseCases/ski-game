import type { Outfit } from '../core/outfit.ts';

// The skier's look posted with each score and drawn beside the name as a
// tiny figure (20 × 24). A look is 13 characters, one per part: palette
// colors as letters (a is PALETTE[0]), headwear, patterns and the ski type as
// digits. Since milestone 22 part 2, three more digits: the ride (0 skis, else
// 1 + the board type's index), the stance (0 regular, 1 goofy) and the
// board graphic's index; a 13-character look rides skis, and an older game
// reads only the first 13 (skis). The API allows [a-z0-9]{0,24}
// (LOOK_FORMAT). Since milestone 37, three more after those when the skier
// wears the avalanche pack: 1, then its two colors as letters (an older
// game ignores them; a 16-character look has no pack). Anything unreadable draws as the default look's color, so
// a bad or old look never breaks a board.
// The palette and lists come from main (setLookTables): importing
// core/outfit.ts here would split it, with config.ts, into a chunk of its
// own that the first load would then fetch.

/** The lists a look indexes: PALETTE's hex colors, then HEADWEAR, PATTERNS and SKI_TYPES ids, in order. */
export interface LookTables {
  palette: readonly string[];
  headwear: readonly string[];
  patterns: readonly string[];
  skis: readonly string[];
  /** BOARD_TYPES in order: each one's id, its graphics' ids and their main colors (core/boards.ts mainColor). */
  boards: readonly { id: string; graphics: readonly string[]; colors: readonly string[] }[];
}

let tables: LookTables = { palette: ['#2c3037'], headwear: ['helmet'], patterns: ['plain'], skis: ['park'], boards: [] };

export function setLookTables(t: LookTables): void {
  tables = t;
}

const PARTS = ['helmet', 'goggleLens', 'gaiter', 'jacket', 'jacketPattern', 'jacketAccent', 'pants', 'pantsPattern', 'pantsAccent', 'boots', 'mittens', 'headwear', 'ski'] as const;
type Part = (typeof PARTS)[number];
function digits(part: Part): readonly string[] | null {
  if (part === 'jacketPattern' || part === 'pantsPattern') return tables.patterns;
  if (part === 'headwear') return tables.headwear;
  if (part === 'ski') return tables.skis;
  return null;
}

export function encodeLook(o: Outfit): string {
  const parts = PARTS.map((part) => {
    const list = digits(part);
    if (list) return String(Math.max(0, list.indexOf(String(o[part]))));
    const i = tables.palette.indexOf(String(o[part]));
    return String.fromCharCode(97 + Math.max(0, i));
  }).join('');
  // The ride, stance and board graphic (milestone 22 part 2), after the old 13.
  const type = Math.max(0, tables.boards.findIndex((b) => b.id === o.board));
  const graphic = Math.max(0, tables.boards[type]?.graphics.indexOf(o.boardGraphic) ?? 0);
  const pack = o.pack ? `1${letter(o.packColor)}${letter(o.packAccent)}` : '';
  return `${parts}${o.ride === 'board' ? type + 1 : 0}${o.stance === 'goofy' ? 1 : 0}${graphic}${pack}`;
}

function letter(hex: string): string {
  return String.fromCharCode(97 + Math.max(0, tables.palette.indexOf(hex)));
}

/** The pack's place in a look: after the 13 parts and the ride, stance and board graphic. */
const PACK_AT = 16;

interface Look {
  colors: Record<string, string>;
  jacketPattern: string;
  pantsPattern: string;
  headwear: string;
  ski: string;
  /** On a board: the board graphic's main color (null on skis). */
  board: string | null;
  /** The avalanche pack's two colors (null without one). */
  pack: readonly [string, string] | null;
}

function decode(look: string): Look {
  const colors: Record<string, string> = {};
  const picks: Record<string, string> = {};
  PARTS.forEach((part, i) => {
    const ch = look.charAt(i);
    const list = digits(part);
    if (list) picks[part] = list[Number(ch)] ?? list[0]!;
    else colors[part] = tables.palette[ch.charCodeAt(0) - 97] ?? tables.palette[0]!;
  });
  // A 13-character look, or a ride this game doesn't know, rides skis.
  const type = tables.boards[Number(look.charAt(PARTS.length)) - 1];
  const board = type ? (type.colors[Number(look.charAt(PARTS.length + 2))] ?? type.colors[0] ?? SKI) : null;
  const color = (at: number): string => tables.palette[look.charCodeAt(at) - 97] ?? tables.palette[0]!;
  const pack = look.charAt(PACK_AT) === '1' ? ([color(PACK_AT + 1), color(PACK_AT + 2)] as const) : null;
  return { colors, jacketPattern: picks.jacketPattern!, pantsPattern: picks.pantsPattern!, headwear: picks.headwear!, ski: picks.ski!, board, pack };
}

const PUMPKIN = '#e8761e';
/** So Faded's base brown, its dark and its tan streak (render/camo.ts FADED_COLORS 1, 0 and 4: not imported, see above). */
const FADED = ['#4a3426', '#3a2a20', '#a3825f'] as const;
/** The holiday sweater's red, white and green (render/camo.ts SWEATER_COLORS 0, 1 and 2). */
const SWEATER = ['#b8282e', '#f3efe6', '#1f6b3c'] as const;
const SKI = '#d5dbe2';

/** The tiny skier for a look, as SVG markup (it holds only colors from the palette, never posted text). */
export function lookSvg(look: string): string {
  const { colors: c, jacketPattern, pantsPattern, headwear, ski, board, pack } = decode(look);
  const p: string[] = [];
  // So Faded wears its own browns.
  if (jacketPattern === 'faded') c.jacket = FADED[0];
  if (pantsPattern === 'faded') c.pants = FADED[0];
  if (jacketPattern === 'sweater') c.jacket = SWEATER[0];
  if (pantsPattern === 'sweater') c.pants = SWEATER[0];
  const rect = (x: number, y: number, w: number, h: number, fill: string): void => {
    p.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`);
  };
  // A snowboard under both boots, in its graphic's main color with a dark edge; or the skis, longer for the big-mountain ski.
  if (board) p.push(`<rect x="1.4" y="21.9" width="17.2" height="2" rx="1" fill="${board}" stroke="#1b1d21" stroke-width="0.5"/>`);
  else {
    const half = ski === 'big' ? 9.6 : 8.4;
    rect(10 - half, 22.2, half * 2, 1.4, SKI);
  }
  // The pack peeks out either side of the jacket, behind it, down to the hips.
  if (pack) rect(5.4, 8.2, 9.2, 7.2, pack[0]);
  // A hood sits behind the head, in the jacket's color: snug round it since milestone 37.
  if (headwear === 'hood') p.push(`<circle cx="10" cy="5" r="3.9" fill="${c.jacket}"/>`);
  // Legs and boots.
  rect(6.9, 15, 2.8, 5.6, c.pants!);
  rect(10.3, 15, 2.8, 5.6, c.pants!);
  if (pantsPattern === 'stripes') {
    rect(6.9, 15, 0.8, 5.6, c.pantsAccent!);
    rect(12.3, 15, 0.8, 5.6, c.pantsAccent!);
  } else if (pantsPattern === 'blocks') {
    rect(6.9, 18, 2.8, 2.6, c.pantsAccent!);
    rect(10.3, 18, 2.8, 2.6, c.pantsAccent!);
  } else if (pantsPattern === 'plaid') {
    rect(6.9, 17.4, 6.2, 0.8, c.pantsAccent!);
  } else if (pantsPattern === 'camo') {
    rect(6.9, 16, 1.8, 1.6, c.pantsAccent!);
    rect(11.2, 18.2, 1.9, 1.8, c.pantsAccent!);
  } else if (pantsPattern === 'faded') {
    rect(6.9, 17, 2.8, 0.8, FADED[2]);
    rect(10.3, 16.4, 2.8, 0.8, FADED[2]);
  } else if (pantsPattern === 'sweater') {
    rect(6.9, 17.2, 6.2, 1, SWEATER[1]);
  }
  rect(6.6, 20.4, 3.2, 1.8, c.boots!);
  rect(10.2, 20.4, 3.2, 1.8, c.boots!);
  // Arms, mittens, the jacket.
  p.push(`<path d="M6.6 9.2 4.4 14.2M13.4 9.2l2.2 5" stroke="${c.jacket}" stroke-width="2.2" stroke-linecap="round"/>`);
  p.push(`<circle cx="4.3" cy="14.6" r="1.3" fill="${c.mittens}"/><circle cx="15.7" cy="14.6" r="1.3" fill="${c.mittens}"/>`);
  p.push(`<path d="M6.2 9.4Q6.2 8 7.6 8h4.8q1.4 0 1.4 1.4V15.6H6.2z" fill="${c.jacket}"/>`);
  if (jacketPattern === 'stripes') rect(6.2, 11.2, 7.6, 1.4, c.jacketAccent!);
  else if (jacketPattern === 'blocks') rect(10, 8, 3.8, 7.6, c.jacketAccent!);
  else if (jacketPattern === 'plaid') {
    rect(6.2, 11.6, 7.6, 0.8, c.jacketAccent!);
    rect(9.6, 8, 0.8, 7.6, c.jacketAccent!);
  } else if (jacketPattern === 'camo') {
    rect(6.2, 9.4, 2.6, 2, c.jacketAccent!);
    rect(10.6, 12.2, 3.2, 2.2, c.jacketAccent!);
    rect(8.4, 13.6, 1.8, 1.4, FADED[1]);
  } else if (jacketPattern === 'faded') {
    p.push(`<path d="M6.2 13.4 13.8 10.2V11.2L6.2 14.4z" fill="${FADED[2]}"/><path d="M6.2 10.6 11 8.4H12.6L6.2 11.3z" fill="${FADED[1]}"/>`);
  } else if (jacketPattern === 'sweater') {
    rect(6.2, 10.6, 7.6, 2.2, SWEATER[1]);
    rect(8.6, 11, 0.9, 1.6, SWEATER[2]);
    rect(10.6, 11, 0.9, 1.6, SWEATER[2]);
  }
  // The pack's padded shoulder straps down the chest, and the sternum strap across them.
  if (pack) {
    rect(7.3, 8, 1.2, 5.6, pack[1]);
    rect(11.5, 8, 1.2, 5.6, pack[1]);
    rect(7.3, 10.4, 5.4, 0.5, '#1d1f23');
  }
  // The head: the gaiter covers the face, the goggles across it.
  p.push(`<circle cx="10" cy="5" r="3.2" fill="${c.gaiter}"/>`);
  const h = c.helmet!;
  switch (headwear) {
    case 'pumpkin':
      p.push(`<circle cx="10" cy="4.8" r="3.9" fill="${PUMPKIN}"/><path d="M8 4.2h1.2M10.8 4.2H12M8.2 6.4q1.8 1.2 3.6 0" stroke="#3a2412" stroke-width="0.8" stroke-linecap="round"/>`);
      break;
    case 'fullface':
      p.push(`<circle cx="10" cy="5" r="3.5" fill="${h}"/>`);
      break;
    case 'beanie':
      p.push(`<path d="M6.8 5C6.8 0.6 13.2 0.6 13.2 5z" fill="${h}"/>`);
      rect(6.6, 3.8, 6.8, 1.3, h);
      break;
    case 'cap':
      p.push(`<path d="M6.8 4.6a3.2 3.2 0 0 1 6.4 0z" fill="${h}"/>`);
      rect(12.6, 3.6, 2.2, 1, h);
      break;
    case 'bucket':
      p.push(`<path d="M7.2 4.4C7.4 1.4 12.6 1.4 12.8 4.4z" fill="${h}"/>`);
      rect(5.4, 3.9, 9.2, 1, h);
      break;
    case 'holiday':
      p.push(`<path d="M6.8 5C6.8 0.6 13.2 0.6 13.2 5z" fill="${SWEATER[0]}"/><circle cx="10" cy="0.9" r="0.9" fill="${SWEATER[1]}"/>`);
      rect(6.6, 3.8, 6.8, 1.3, SWEATER[1]);
      break;
    case 'santa':
      p.push(`<path d="M6.8 4.4C7.6 1.2 11 0.4 15.4 2.2 12.4 2.2 13 3 13.2 4.4z" fill="${h}"/><circle cx="15.6" cy="2.4" r="1" fill="#ece8de"/>`);
      rect(6.6, 3.7, 6.8, 1.2, '#ece8de');
      break;
    case 'hood':
    default:
      p.push(`<path d="M6.8 4.6a3.2 3.2 0 0 1 6.4 0z" fill="${h}"/>`);
  }
  if (headwear !== 'pumpkin') rect(7, 4.6, 6, 1.5, c.goggleLens!);
  return `<svg class="lb-look" viewBox="0 0 20 24" width="20" height="24" aria-hidden="true">${p.join('')}</svg>`;
}
