import { isChristmasActive } from './christmas.ts';
import { giftLine } from './gift.ts';

// The title screen at Christmas (seasonal, see christmas.ts): a second SVG
// laid exactly over ui/titleArt.ts's painting (same view box, same
// cropping) with a string of lights swagged across the sky, lights along the
// chairlift's rope, stars and baubles on the pines, a Santa hat on the rider
// in the air, a big Christmas tree, a snowman with presents; snow falling
// over it all (CSS, christmas.css: the browser moves the flakes, nothing
// runs per frame in the game); and a greeting under the title's description.
// The painting's own numbers are repeated here, so ui/titleArt.ts stays
// untouched: if the painting changes, these move with it by hand.

const RED = '#e8312a';
const GOLD = '#ffc93a';
const BLUE = '#3f9bff';
const WARM = '#fff2c4';
const GREEN = '#2fbf5b';
const BULBS = [RED, GOLD, BLUE, WARM, GREEN];
const WIRE = '#20352a';

/** A bulb hanging from the wire at (x, y), a cap and a glass drop. */
function bulb(x: number, y: number, color: string, s = 1): string {
  return `<rect x="${x - 2 * s}" y="${y}" width="${4 * s}" height="${3 * s}" fill="${WIRE}"/><ellipse cx="${x}" cy="${y + 7 * s}" rx="${3.6 * s}" ry="${5 * s}" fill="${color}"/>`;
}

/** Bulbs every `step` along a quadratic from a to b through control c (the wire drawn too). */
function swag(ax: number, ay: number, cx: number, cy: number, bx: number, by: number, count: number, offset: number, s = 1): string {
  let out = `<path d="M${ax} ${ay} Q${cx} ${cy} ${bx} ${by}" fill="none" stroke="${WIRE}" stroke-width="${2 * s}"/>`;
  for (let i = 1; i < count; i++) {
    const u = i / count;
    const x = (1 - u) ** 2 * ax + 2 * u * (1 - u) * cx + u * u * bx;
    const y = (1 - u) ** 2 * ay + 2 * u * (1 - u) * cy + u * u * by;
    out += bulb(x, y, BULBS[(i + offset) % BULBS.length]!, s);
  }
  return out;
}

/** The painting's chairlift (ui/titleArt.ts LIFT_FROM, LIFT_TO, TOWERS, SAG): a small bulb every few pixels along the rope. */
function liftLights(): string {
  const from: [number, number] = [1188, 708];
  const to: [number, number] = [1330, 552];
  const along = (t: number): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  const supports: [number, number][] = [from, along(0.27), along(0.53), along(0.79), to];
  let out = '';
  let n = 0;
  for (let i = 0; i < supports.length - 1; i++) {
    const [ax, ay] = supports[i]!;
    const [bx, by] = supports[i + 1]!;
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2 + 10;
    for (let k = 1; k < 5; k++) {
      const u = k / 5;
      const x = (1 - u) ** 2 * ax + 2 * u * (1 - u) * cx + u * u * bx;
      const y = (1 - u) ** 2 * ay + 2 * u * (1 - u) * cy + u * u * by;
      out += `<circle cx="${x}" cy="${y + 2.5}" r="2.2" fill="${BULBS[n++ % BULBS.length]}"/>`;
    }
  }
  return out;
}

/** A five-pointed star at (x, y), outer radius r. */
function star(x: number, y: number, r: number): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 === 0 ? r : r * 0.42;
    d += `${i === 0 ? 'M' : 'L'}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)} `;
  }
  return `<path d="${d}Z" fill="${GOLD}" stroke="#c98a12" stroke-width="1"/>`;
}

/** The painting's pines (ui/titleArt.ts `spots`): a star on each tip and a few baubles on the tiers. */
function pineDecor(): string {
  const spots: readonly [number, number, number][] = [
    [1090, 760, 1.1], [1150, 790, 1.4], [1215, 770, 1.0], [1280, 800, 1.5], [1350, 780, 1.2], [1420, 810, 1.6],
    [1490, 790, 1.1], [1560, 820, 1.5], [60, 840, 1.3], [130, 860, 1.6], [1010, 800, 0.9],
  ];
  let out = '';
  spots.forEach(([x, y, s], i) => {
    out += star(x, y - 70 * s - 2 * s, 7 * s);
    // Baubles near each tier's edge (the painting's tiers end at y - 22s and y).
    const balls: [number, number][] = [
      [-10, -30],
      [9, -27],
      [-18, -5],
      [3, -8],
      [19, -4],
    ];
    balls.forEach(([bx, by], j) => {
      out += `<circle cx="${x + bx * s}" cy="${y + by * s}" r="${2.6 * s}" fill="${BULBS[(i + j) % BULBS.length]}"/>`;
    });
  });
  return out;
}

/** A Santa hat on the rider in the air, inside the painting's own transform for them. */
function santaHat(): string {
  return (
    `<g transform="translate(830 560) rotate(-28) scale(3.2)">` +
    `<path d="M-2.7 -11 Q-1.6 -14.6 1.4 -15.6 Q3.8 -16.2 4.9 -14.4 L2.8 -13.6 Q2.6 -12.4 2.8 -11Z" fill="${RED}"/>` +
    `<rect x="-3.2" y="-11.6" width="6.4" height="1.6" rx="0.8" fill="#f4f8fc"/>` +
    `<circle cx="5" cy="-14.2" r="1" fill="#f4f8fc"/></g>`
  );
}

/** A present: a box with a ribbon each way and a bow. */
function present(x: number, y: number, w: number, h: number, box: string, ribbon: string): string {
  return (
    `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${box}"/>` +
    `<rect x="${x + w / 2 - 1.5}" y="${y - h}" width="3" height="${h}" fill="${ribbon}"/>` +
    `<rect x="${x}" y="${y - h / 2 - 1.5}" width="${w}" height="3" fill="${ribbon}"/>` +
    `<path d="M${x + w / 2} ${y - h} q-6 -6 -7 -1 q1 3 7 1 q6 -6 7 -1 q-1 3 -7 1" fill="${ribbon}"/>`
  );
}

/** A snowman standing on the snow at (x, y), with a scarf and a hat. */
function snowman(x: number, y: number): string {
  return (
    `<circle cx="${x}" cy="${y - 16}" r="17" fill="#ffffff" stroke="#d3e0ee" stroke-width="2"/>` +
    `<circle cx="${x}" cy="${y - 42}" r="12" fill="#ffffff" stroke="#d3e0ee" stroke-width="2"/>` +
    `<circle cx="${x}" cy="${y - 61}" r="9" fill="#ffffff" stroke="#d3e0ee" stroke-width="2"/>` +
    `<path d="M${x - 9} ${y - 53} L${x + 9} ${y - 53} L${x + 6} ${y - 50} L${x - 6} ${y - 50}Z" fill="${RED}"/>` +
    `<path d="M${x + 3} ${y - 52} l4 10 l-5 -1Z" fill="${RED}"/>` +
    `<rect x="${x - 10}" y="${y - 72}" width="20" height="3" fill="#1d2630"/><rect x="${x - 6}" y="${y - 84}" width="12" height="12" fill="#1d2630"/>` +
    `<circle cx="${x - 3}" cy="${y - 63}" r="1.3" fill="#1d2630"/><circle cx="${x + 3}" cy="${y - 63}" r="1.3" fill="#1d2630"/>` +
    `<path d="M${x} ${y - 60} l7 1.5 l-7 1.5Z" fill="#ff7a1a"/>` +
    `<circle cx="${x}" cy="${y - 44}" r="1.4" fill="#1d2630"/><circle cx="${x}" cy="${y - 38}" r="1.4" fill="#1d2630"/>`
  );
}

/**
 * The big Christmas tree on the left of the title: four tiers with a lit
 * side and a shaded side, a gold garland swagged across each tier, baubles,
 * bulbs (every other one twinkles, christmas.css), a glowing star and
 * presents under it. It stands on the run's snow at (x, y), height about 300.
 */
function bigTree(x: number, y: number): string {
  const DARK = '#1f6b3c';
  const LIT = '#2e8a4e';
  // Tiers from the bottom: [base y offset, top y offset, half width].
  const tiers: [number, number, number][] = [
    [-26, -128, 92],
    [-96, -188, 74],
    [-158, -240, 56],
    [-212, -288, 38],
  ];
  let out = `<ellipse cx="${x + 6}" cy="${y + 2}" rx="104" ry="12" fill="#d3e0ee"/>`;
  out += `<rect x="${x - 11}" y="${y - 34}" width="22" height="36" fill="#7a5233"/>`;
  for (const [b, t, w] of tiers) {
    out += `<path d="M${x} ${y + t} L${x + w} ${y + b} L${x - w} ${y + b}Z" fill="${LIT}"/>`;
    out += `<path d="M${x} ${y + t} L${x + w} ${y + b} L${x} ${y + b}Z" fill="${DARK}"/>`;
    // Snow on the tier's lower edge.
    out += `<path d="M${x - w} ${y + b} Q${x} ${y + b + 7} ${x + w} ${y + b} L${x + w - 6} ${y + b - 4} Q${x} ${y + b + 2} ${x - w + 6} ${y + b - 4}Z" fill="#f4f8fc"/>`;
  }
  // A garland across each tier, then bulbs along it.
  let n = 0;
  tiers.forEach(([b, t, w], i) => {
    const gy = y + b - (b - t) * 0.42;
    const half = w * 0.62;
    out += `<path d="M${x - half} ${gy - 6} Q${x} ${gy + 14} ${x + half} ${gy + 4}" fill="none" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>`;
    const count = 4 + (3 - i);
    for (let k = 0; k <= count; k++) {
      const u = k / count;
      const bx = (1 - u) ** 2 * (x - half) + 2 * u * (1 - u) * x + u * u * (x + half);
      const by = (1 - u) ** 2 * (gy - 6) + 2 * u * (1 - u) * (gy + 14) + u * u * (gy + 4);
      const cls = n % 2 === 0 ? '' : ' class="xmas-twinkle"';
      out += `<circle cx="${bx.toFixed(1)}" cy="${(by + 3).toFixed(1)}" r="3.4" fill="${BULBS[n++ % BULBS.length]}"${cls}/>`;
    }
    // Baubles near the tier's bottom corners and middle.
    const by = y + b - 10;
    out += `<circle cx="${x - w * 0.62}" cy="${by}" r="6" fill="${RED}"/><circle cx="${x - w * 0.62 - 2}" cy="${by - 2}" r="1.6" fill="#ffffff" opacity="0.7"/>`;
    out += `<circle cx="${x + w * 0.18}" cy="${by + 2}" r="6" fill="${BLUE}"/><circle cx="${x + w * 0.18 - 2}" cy="${by}" r="1.6" fill="#ffffff" opacity="0.7"/>`;
    out += `<circle cx="${x + w * 0.66}" cy="${by - 3}" r="5" fill="${GOLD}"/>`;
  });
  // The star with a soft glow.
  out += `<circle cx="${x}" cy="${y - 294}" r="22" fill="${GOLD}" opacity="0.25" class="xmas-twinkle"/>`;
  out += star(x, y - 294, 17);
  // Presents under it.
  out +=
    present(x - 80, y + 6, 30, 22, RED, GOLD) +
    present(x - 48, y + 8, 24, 30, '#2f62d0', WARM) +
    present(x - 16, y + 10, 32, 22, GREEN, RED) +
    present(x + 20, y + 8, 22, 28, GOLD, RED) +
    present(x + 46, y + 10, 20, 14, RED, WARM);
  return out;
}

function overlay(): string {
  return (
    `<svg class="xmas-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">` +
    // Lights swagged across the top of the sky, two strings.
    swag(-20, 34, 260, 120, 560, 30, 9, 0) +
    swag(560, 30, 860, 116, 1160, 34, 9, 2) +
    swag(1160, 34, 1420, 110, 1640, 30, 8, 4) +
    liftLights() +
    pineDecor() +
    santaHat() +
    // The big Christmas tree on the left of the run, clear of the sign.
    bigTree(275, 812) +
    // A snowman and presents on the snow right of the kicker, clear of the sign and in front of the trees.
    snowman(928, 800) +
    present(950, 806, 14, 12, RED, GOLD) +
    present(966, 806, 11, 17, '#2f62d0', WARM) +
    `</svg>`
  );
}

/** Falling flakes: a fixed set, each its own column, size, speed and start (christmas.css moves them). */
function flakes(): string {
  let out = '<div class="xmas-flakes">';
  for (let i = 0; i < 28; i++) {
    const left = (i * 37.3) % 100;
    const size = 3 + ((i * 7) % 5);
    const time = 9 + ((i * 13) % 9);
    const delay = -((i * 5.7) % time);
    const drift = ((i * 11) % 7) - 3;
    out += `<i style="left:${left.toFixed(1)}%;width:${size}px;height:${size}px;animation-duration:${time}s;animation-delay:${delay.toFixed(1)}s;--drift:${drift * 6}px"></i>`;
  }
  return `${out}</div>`;
}

/**
 * Decorates the title (once, at startup, when the season is on): the
 * painting behind the menus (`scenery`, after ui/titleArt.ts fills it) and
 * the title's sign (`titleSign`, the TitleScreen's element).
 */
export function decorateTitle(scenery: HTMLElement, titleSign: HTMLElement): void {
  if (!isChristmasActive()) return;
  scenery.insertAdjacentHTML('beforeend', overlay() + flakes());
  const sub = titleSign.querySelector('.board-sub');
  if (sub) {
    const p = document.createElement('p');
    p.className = 'xmas-greeting';
    p.textContent = 'Happy holidays! Lights are up on the mountain until January 5.';
    const gift = giftLine();
    if (gift) {
      const g = document.createElement('span');
      g.className = 'xmas-gift-line';
      g.textContent = gift;
      p.append(document.createElement('br'), g);
    }
    sub.after(p);
  }
}
