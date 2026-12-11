import { CONFIG } from '../config.ts';
import { readStored, writeStored } from '../core/storage.ts';
import { keycap, padcap } from './keyNames.ts';
import { isTouchScreen } from './phone.ts';

/** "Crashed" notice shown while the skier tumbles, naming the respawn key. */
export function mountCrashHint(hud: HTMLElement): { show(visible: boolean): void; setKey(key: string, wait: boolean): void } {
  const el = document.createElement('div');
  el.className = 'crash-hint';
  el.hidden = true;
  hud.appendChild(el);
  return {
    show(visible: boolean): void {
      if (el.hidden === visible) el.hidden = !visible;
    },
    /** `wait`: the skier stays down until the key is pressed (the crash setting), so it isn't skipping anything. */
    setKey(key: string, wait: boolean): void {
      el.textContent = wait ? `Crashed! Press ${key} to get up` : `Crashed! Press ${key} to skip`;
    },
  };
}

/**
 * Shows "Click to play" whenever the page doesn't have keyboard focus, which
 * is the usual state of a game embedded in another page until it's clicked.
 */
export function mountFocusHint(hud: HTMLElement): void {
  const el = document.createElement('div');
  el.className = 'focus-hint';
  el.textContent = isTouchScreen() ? 'Tap to play' : 'Click to play';
  hud.appendChild(el);

  const sync = (): void => {
    el.hidden = document.hasFocus();
  };
  window.addEventListener('focus', sync);
  window.addEventListener('blur', sync);
  sync();
}

/** Saved once the first-person tip has been shown, or first person was used: it never shows again. */
const FIRST_PERSON_TIP = 'tips.firstPerson.v1';

/**
 * First person (milestone 18) is one key away but easy to miss. Once, after
 * `CONFIG.tips.firstPersonAfter` seconds of riding in the chase camera, a tip
 * names the camera key; it stays `firstPersonTime` seconds of riding (hidden
 * while a menu is open or the skier is down, then back for what's left).
 * Shown once, or first person used any way (`used`), it's remembered and never
 * comes back. Blocked storage only means it may show again next visit.
 * `update` runs every frame and allocates nothing.
 */
export function mountFirstPersonTip(hud: HTMLElement): {
  setKey(label: string, pad: boolean): void;
  used(): void;
  update(frameTime: number, riding: boolean): void;
} {
  const el = document.createElement('div');
  el.className = 'tip';
  el.setAttribute('role', 'status');
  el.hidden = true;
  const tag = document.createElement('span');
  tag.className = 'tip-tag';
  tag.textContent = 'Tip';
  const text = document.createElement('span');
  text.className = 'tip-text';
  el.append(tag, text);
  hud.appendChild(el);

  let seen = readStored(FIRST_PERSON_TIP) === '1';
  let ridden = 0;
  let left = 0;
  const remember = (): void => {
    if (seen) return;
    seen = true;
    writeStored(FIRST_PERSON_TIP, '1');
  };

  return {
    setKey(label: string, pad: boolean): void {
      text.replaceChildren('Press ', pad ? padcap(label) : keycap(label), ' to ride in first person, and again to switch back');
    },
    used(): void {
      remember();
      left = 0;
      el.hidden = true;
    },
    update(frameTime: number, riding: boolean): void {
      if (left > 0) {
        if (el.hidden === riding) el.hidden = !riding;
        if (!riding) return;
        left -= frameTime;
        if (left <= 0) el.hidden = true;
        return;
      }
      if (seen || !riding) return;
      ridden += frameTime;
      if (ridden < CONFIG.tips.firstPersonAfter) return;
      remember();
      left = CONFIG.tips.firstPersonTime;
      el.hidden = false;
    },
  };
}
