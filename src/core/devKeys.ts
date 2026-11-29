// The developer's keys (milestone 25): fixed, not rebindable, and listened
// for only in the developer's chunk, so nobody else's game knows them. Read
// every step, so this file is in the obfuscation's EXCLUDE list (no text).
// Like core/input.ts's Keyboard: by KeyboardEvent.code, presses latched
// until the step reads them, and nothing while a menu is open or a box is
// being typed in.

/**
 * The keys: take off and land, aim (held), fire; Space hovers while flying
 * and fires while aiming. Milestone 35 (the user's pick): flight is on O, in
 * a row with U and I; Y is the chat's (milestone 27), for everyone.
 */
export const DEV_CODES = { fly: 'KeyO', aim: 'KeyU', fire: 'KeyI', space: 'Space' } as const;

export type DevKey = keyof typeof DEV_CODES;

/**
 * The same on a controller (milestone 26, the user's pick): Y takes off and
 * lands, LT held aims, RT fires; A hovers while flying (it fires too while
 * aiming), as Space does. Only this chunk knows them.
 */
export const DEV_PADS = { fly: 'PadY', aim: 'PadLT', fire: 'PadRT', space: 'PadA' } as const;

export interface DevButton {
  held: boolean;
  pressed: boolean;
}

export class DevKeys {
  readonly fly: DevButton = { held: false, pressed: false };
  readonly aim: DevButton = { held: false, pressed: false };
  readonly fire: DevButton = { held: false, pressed: false };
  readonly space: DevButton = { held: false, pressed: false };
  private readonly down = { fly: false, aim: false, fire: false, space: false };
  private readonly latch = { fly: false, aim: false, fire: false, space: false };
  private readonly listening: () => boolean;

  /** `listening` says whether the game takes keys now (no menu open). */
  constructor(listening: () => boolean) {
    this.listening = listening;
    window.addEventListener('keydown', (e) => {
      const key = keyOf(e.code);
      if (!key || !this.listening() || typing(e.target)) return;
      if (key !== 'space') e.preventDefault();
      if (this.down[key]) return; // auto-repeat
      this.down[key] = true;
      this.latch[key] = true;
    });
    window.addEventListener('keyup', (e) => {
      const key = keyOf(e.code);
      if (key) this.down[key] = false;
    });
    window.addEventListener('blur', () => this.clear());
  }

  /** A pad code going down or up (main hands every one over while riding): its power, if it has one. */
  pad(code: string, down: boolean): void {
    const key = code === DEV_PADS.fly ? 'fly' : code === DEV_PADS.aim ? 'aim' : code === DEV_PADS.fire ? 'fire' : code === DEV_PADS.space ? 'space' : null;
    if (!key) return;
    if (!down) {
      this.down[key] = false;
      return;
    }
    if (!this.listening() || this.down[key]) return;
    this.down[key] = true;
    this.latch[key] = true;
  }

  /** Copies the held keys and the presses since the last sample into the buttons. */
  sample(): void {
    this.copy('fly', this.fly);
    this.copy('aim', this.aim);
    this.copy('fire', this.fire);
    this.copy('space', this.space);
  }

  /** Drops everything held (a menu opened, the window lost focus). */
  clear(): void {
    for (const key of KEYS) {
      this.down[key] = false;
      this.latch[key] = false;
    }
  }

  private copy(key: DevKey, b: DevButton): void {
    b.held = this.down[key];
    b.pressed = this.latch[key];
    this.latch[key] = false;
  }
}

/**
 * The mouse while scoped (milestone 35, the user's pick: the scope follows
 * the mouse, the one dev-only exception to CLAUDE.md's no-mouse-look rule).
 * No pointer lock: it adds up how far the cursor moved over the game's
 * canvas since the last frame read it, and where it is, so a cursor held at
 * the window's edge (where it can't move on) keeps turning the aim. Nothing
 * while a menu is open. Nobody else's game has these listeners.
 */
export class DevMouse {
  /** Pixels moved since the last take (right and down positive). */
  private dx = 0;
  private dy = 0;
  /** Where the cursor is (CSS px in the window), and whether it is over the game's canvas. */
  x = 0;
  y = 0;
  inside = false;

  constructor(listening: () => boolean) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.x = e.clientX;
      this.y = e.clientY;
      this.inside = e.target instanceof HTMLCanvasElement && e.target.parentElement?.id === 'app';
      if (!this.inside || !listening()) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    document.documentElement.addEventListener('pointerleave', () => {
      this.inside = false;
    });
    window.addEventListener('blur', () => {
      this.inside = false;
    });
  }

  /** Writes the pixels moved since the last call into `out` and resets them. */
  take(out: { x: number; y: number }): void {
    out.x = this.dx;
    out.y = this.dy;
    this.dx = 0;
    this.dy = 0;
  }
}

const KEYS: readonly DevKey[] = ['fly', 'aim', 'fire', 'space'];

function keyOf(code: string): DevKey | null {
  return code === DEV_CODES.fly ? 'fly' : code === DEV_CODES.aim ? 'aim' : code === DEV_CODES.fire ? 'fire' : code === DEV_CODES.space ? 'space' : null;
}

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable) ||
    (target instanceof Element && target.closest('.lil-gui') !== null)
  );
}
