# Seasonal: Christmas 2026

A holiday look for Park Laps that switches itself off on **January 5, 2027 at
midnight, in each player's own time zone**. No deploy is needed for that: the
code checks the date when the game loads.

## What it adds

- **Lit pines on every map.** Some of the pines get a string of colored bulbs
  and a gold star on top. Only pines that are drawn on every quality preset
  are lit, so a bulb never hangs in the air where Low thinned a tree out.
  The bulbs are unlit, fogged instanced meshes (no real lights, no shadows):
  one draw call per 320 m tile on Low, two on Medium and High, where the two
  halves twinkle out of step. Low lights about 16% of the eligible pines (Medium 28%, High 36%) and
  never twinkles.
- **Light flurries** in clear weather (`CHRISTMAS.flurries`, a share of the
  preset's flake budget: about 43 flakes on Low). Weathers that already snow
  are unchanged.
- **The title screen** gets swags of lights across the sky, bulbs on the
  chairlift rope, stars and baubles on the pines, a Santa hat on the rider, a
  big decorated Christmas tree with presents, a snowman, CSS snow falling, a string of lights along the sign
  and a one-line greeting. Reduced-motion players get no falling snow and no
  twinkle.
- **Sleigh bells**: a short jingle on the first map load of the visit (with a
  "Happy holidays" toast) and on a new personal-best combo. The sound is a
  seeded recipe rendered once, like the rest of `src/audio/`.

Nothing in the simulation, scoring, saves, leaderboards or multiplayer changes.
No new storage key, no new dependency. The boot screen and `boot.ts` are
untouched, so nothing loads before the first input.

## Where it lives

All of it is in `src/seasonal/`:

| File | What it does |
| --- | --- |
| `christmas.ts` | The switch: `CHRISTMAS` (enabled, end date, flurries), `isChristmasActive()`, `startChristmas()`, the greeting |
| `christmasWorld.ts` | The lit pines for a built map |
| `christmasTitle.ts` | The title screen's decorations |
| `christmas.css` | Title and sign styles, all under `html.xmas` |
| `jingle.ts` | The sleigh-bell sound |

`src/main.ts` calls it from six places, each a line or a short block. Search
`main.ts` for `hristmas`, `decorateTitle` and `Jingle` to find them.

## Testing

- `?xmas=on` forces it on (after January 5 too).
- `?xmas=off` forces it off.

## Turning it off early

Set `enabled: false` in `CHRISTMAS` in `src/seasonal/christmas.ts` and push to
`main`. Everything checks that one flag. The code stays in the build but does
nothing.

## Removing it

Revert the commit that added it (`git revert <sha>`), or by hand:

1. Delete `src/seasonal/`.
2. In `src/main.ts`, delete the four `./seasonal/` imports and the six calls
   (`startChristmas()`, the `playJingle` line in the combo bank, `decorateTitle`,
   the `isChristmasActive()` block in `loadMap`, and the greeting block after
   `closeMenus()` in `loadMap`).
3. Delete this file and the "Seasonal" section of `ARCHITECTURE.md`.

The same folder and switch can hold next year's version: change the end date
and the year in the comments.
