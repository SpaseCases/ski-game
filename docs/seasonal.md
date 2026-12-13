# Seasonal: Christmas 2026

A holiday look for Park Laps that switches itself off on **January 5, 2027 at
midnight, in each player's own time zone**. No deploy is needed for that: the
code checks the date when the game loads.

## What it adds

- **Every pine is a Christmas tree.** Each pine on every map gets eight
  colored bulbs and a gold star, built into the pine model itself
  (`christmasTrees.ts` through `render/models.ts setPineDress`), so the trees
  cost no extra draw calls: they stay one instanced mesh per tile. The far
  stand-in pines get a small glint at the top. The bulbs and star glow from
  their own color (no real lights): faintly by day, fully at night
  (`render/decor.ts scatterSelfLit`, read in `setWindowGlow`). A pine is 117
  triangles instead of 77, the far one 9 instead of 5. Aspens and dead snags
  stay plain.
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

- **A holiday gift that players keep** (`gift.ts`): a holiday sweater jacket,
  candy-cane skis (park, big and carving) and boards (all three types), and a
  holiday beanie. Anyone who plays from **December 16 through December 25,
  2026** (their own time) gets the set for free, with a one-time toast, and
  keeps it after the season ends. Before December 16 the title says when it
  comes. Until it is given, those items are hidden in the Locker and the
  editors (the developer still sees them).

Nothing in the simulation, scoring, leaderboards or multiplayer changes. One
new storage key, `gifts.v1` (the gifts a browser has been given; Erase clears
it). No new dependency. The boot screen and `boot.ts` are
untouched, so nothing loads before the first input.

## Where it lives

All of it is in `src/seasonal/`:

| File | What it does |
| --- | --- |
| `christmas.ts` | The switch: `CHRISTMAS` (enabled, end date, flurries), `isChristmasActive()`, `startChristmas()`, the greeting |
| `christmasTrees.ts` | Bulbs and a star on every pine (hooks into `render/models.ts` and `render/decor.ts`) |
| `gift.ts` | The holiday gift's dates and the toast and title line |
| `christmasTitle.ts` | The title screen's decorations |
| `christmas.css` | Title and sign styles, all under `html.xmas` |
| `jingle.ts` | The sleigh-bell sound |

`src/main.ts` calls it from a few places, each a line or a short block, all
marked; search `main.ts` for `seasonal`.

## Testing

- `?xmas=on` forces it on (after January 5 too).
- `?xmas=off` forces it off.
- `?xmas-gift=on` gives the holiday set now (while Christmas is on), whatever
  the date; `?xmas-gift=off` holds it back.

## Turning it off early

Set `enabled: false` in `CHRISTMAS` in `src/seasonal/christmas.ts` and push to
`main`. Everything checks that one flag. The code stays in the build but does
nothing.

## Removing it

Revert the commit that added it (`git revert <sha>`), or by hand:

1. Delete `src/seasonal/`.
2. In `src/main.ts`, delete the five `./seasonal/` imports and their calls
   (`startChristmas()`, `decorateTrees()`, `claimHolidayGift()`, the
   `playJingle` line in the combo bank, `decorateTitle`, the `prepareJingle`
   line in `loadMap`, and the gift and greeting block after `closeMenus()` in
   `loadMap`). Search `main.ts` for `seasonal`.
3. Delete this file and the "Seasonal" section of `ARCHITECTURE.md`.

**Keep the gift's items.** Players own the holiday set forever, so removing
the season must leave `src/core/gifts.ts`, the `holiday` beanie, the
`sweater` pattern and the candy-cane ski and board graphics in place (they live
outside `src/seasonal/`). Only `seasonal/gift.ts` goes: with it gone, nobody new
is given the set, and everyone who has it keeps it.

The same folder and switch can hold next year's version: change the end date
and the year in the comments.
