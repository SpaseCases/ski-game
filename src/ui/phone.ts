// Phones and tablets (milestone 36). A phone is ridden with a controller or a
// keyboard (milestone 26), and a finger taps the menus and starts the game, so
// the words that say "click" say "tap" on a touch screen. The sizing is CSS
// (phone.css, by the window's size alone); this file has what scripts need.

/** True when the main pointer is a finger (a phone or tablet), so "click" reads as "tap". */
export function isTouchScreen(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/**
 * The menu's padding above and below its sign, in px, as laid out now
 * (style.css .menu: 58 + 16 on a Chromebook; less on a short screen,
 * phone.css; more where a notch or the home bar takes room). The editors fit their grids
 * into the window's height less this. Read on opening and on resize, never
 * per frame.
 */
export function menuPadY(el: Element): number {
  const menu = el.closest('.menu');
  if (!menu) return 74;
  const style = getComputedStyle(menu);
  // The border is the notch's and the home bar's room (phone.css), 0 elsewhere.
  return (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
}
