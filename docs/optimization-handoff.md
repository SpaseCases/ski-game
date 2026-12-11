# Optimization pass: handoff for the PC session

Branch `claude/project-thread-yownw4`, from main at `6b9c95a` (Milestone 42). Done in a cloud session on 2026-12-11 at Case's request ("Do an aggressive optimization pass ... leave something for the code to find for testing and polish"). The cloud browser can't run WebGL, so **none of this has been played or measured in a browser.** It was checked with `npm run build`, the sim and model tools and Node benches only. This note is the PC session's starting point; it works alongside milestone 43 in `docs/polish-milestones.md`, which stays the spec (its measuring table, hard lines and questions for Case still apply).

## What changed, and why

Each change is its own commit, so one that doesn't pay on the Chromebook can be reverted alone.

| Commit | File | Change | Why | Checked |
|---|---|---|---|---|
| `ece8555` | `src/render/skiModel.ts` | The ski builder caches the color lookup per hex (`rgbCache`, cleared past 4,096), writes triangles through one `pushTri` instead of per-triangle arrays, reuses the clip buffer instead of `splice(...spread)`, drops a closure and a `[false, true]` array per corner, and caches the carved rise at a corner | Carved skis rebuild at each stroke end in the ski editor and for every carved rider joining a lobby (M42 measured ~11 ms a Big ski on the PC) | Every carved and stock ski hashes the same as main (`tools/model/skiHash.ts` and a carved-shape hash over 7 shapes × 3 models × both sides). Node bench: all shapes 399 → 268–308 ms, the busiest Big shape ~72 → ~50 ms a ski |
| `542b96d` | `src/render/slalomView.ts` | Keeps each pole's drawn bend (`drawnX`, `drawnZ`, NaN at first), snaps bends under 1e-5 to 0, and sets `instanceMatrix.needsUpdate` only when a pole moved | It re-uploaded every gate's matrices every frame on Slalom (ARCHITECTURE lead) | `tools/sim/course.ts` identical; the look is the same by construction (the same matrices, uploaded less often) but **unplayed** |
| `1279b33` | `src/render/lightPools.ts` | The pools' fragment code sits behind `if ( poolCount > 0 )`, a uniform branch | The night light pools' per-pixel loop ran by day on every lit material (ARCHITECTURE lead) | Builds; shader compiles **unchecked in a browser** |
| `33cd8c5` | `src/render/world.ts` | `disposeTree(root, materials = true)`; `setQuality` frees the decor with `materials` false | The decor's materials are module-level and shared by the rebuilt decor; disposing them dropped their programs and recompiled them mid-ride at every Auto step (ARCHITECTURE lead, "suspected hitch") | Builds; **the hitch itself is unmeasured** |
| `d016d0b` | `src/render/skierRig.ts` | The lower jacket tests a ring point against a box round each thigh (`thighBox`, `nearThigh`) before `pushOutOfThigh` | `pushOutOfThigh` was the biggest cost in `rig.apply` (690 ms self of ~1.5 s in a 20,000-frame profile) and moves a point only ~6% of the time | Rig output hashed every 7th frame over 3,000 posed frames, both outfits: identical to main. `rig.apply` ~33–50 µs → ~26–29 µs in Node (×16 riders in a full lobby) |
| `6efc08e` | `ARCHITECTURE.md` | Fragile notes for all of the above | | |

Every `tools/sim` output and every `tools/model` output (budget, skis, clearance, skiHash) is byte-identical to main's. The bundle grew by under 1 KB in all (main 608.02 → 608.31 KB, skierView 769.87 → 770.44 KB). Nothing new loads before the first input. No dependency, Worker or Firestore change.

## Play-test these on the Chromebook (Low, then Auto)

Use the production build (`npm run build`, `npm run preview`): obfuscation changes the costs. Turn on the frame-rate readout. On the PC, Chrome DevTools at 4× CPU slowdown and a 1366×657 window stands in.

1. **Slalom:** ride a full run through the gates. The poles must still bend and spring back when hit, and settle straight. Watch for a pole frozen bent, or one that never shows its bend (that would mean the change check missed a move). Compare frame time against main on the same run.
2. **Night (any map with lamps, Park is fine) and then bluebird:** the headlamp and lamp pools must look exactly as on main at night. By day nothing should change. Take the same screenshot spot on main and on the branch for each and diff them. Check the console for shader compile errors on both.
3. **Auto quality step:** on Auto, force it to step down (a heavy map like the City or Freeride town, or the DevTools slowdown). Before the change a step recompiled the decor's shaders mid-ride; look for a hitch at the step in a DevTools performance trace (a `compileShader` / `linkProgram` block), on main and on the branch. Then change the preset by hand (Low, Medium, High, back) and check trees, cloth flags, decals and lit windows still draw on every preset with no missing or black material.
4. **The ski editor:** paint and shape a carved ski (the busy Big shape is the worst case); at each stroke end the 3D ski rebuilds. It must look the same as on main, and the stall at stroke end should be shorter.
5. **A full lobby (15 bots, carved and painted skis, jackets on):** frame time with everyone in view, and joining while carved riders arrive. The jacket hem round the thighs must look the same in crouches, grabs and crashes (the thigh-box change; look at the lower jacket from the side in a deep tuck).
6. Embed test (`embed-test.html`), console clean, a lobby against the local Worker with `?boards=test`.

If any of these shows a regression, revert that one commit; they don't depend on each other.

## Left for the PC on purpose

These need a real GPU, a Chromebook or Case's say, so the cloud session didn't touch them:

- **Milestone 43's measuring table.** Nothing here was measured in a browser. Fill the table first; it decides which of the items below are worth doing.
- **Low's far-tree band (a proposal for Case, not a fix).** Low's view (240 m) runs past `treeDetail` (220 m), so Low builds far-tree stand-ins for a 20 m band that's about 88% fog. Dropping it (or moving `treeDetail` to the view) saves draw work but changes the look at the fog's edge, so it needs screenshots and Case's yes.
- **Auto's thresholds and ladder, LOD distances, quality defaults:** only worth touching with Chromebook numbers.
- **Culling features, rails, gates, lifts and checkpoints:** the camera's far plane already culls what's past the fog, so the gain is probably small; check the draw-call count on the Park and Jam Park first.
- **Other riders off screen:** skipping a remote rider's rig and pose work while it's out of view could pay in a full lobby, but it risks a pop or stale pose when they come back into view, and the stand-in and LOD logic in `src/multiplayer/riders.ts` already caps the full riders. Try it only if the lobby numbers say so.
- **Busy carved shapes:** a carved ski over the triangle cap is rebuilt more than once while the builder backs off; a count-only first pass would avoid the waste. Mirroring the left ski for the right (M42's idea) doesn't work in general: pair graphics and asymmetric outlines differ by side.
- **Per-frame allocations (~38 KB a frame, mostly inside Three.js) and the 30–50 ms GC after a map load:** needs a DevTools allocation profile on the running game.
- **Shader warm-up at first sight** (the first avalanche, the first night lamp, the first lobby rider): find them in a trace and warm the cheap ones in `scene.ts compileShaders`.
- **The 750 KB chunk warning** (`skierView` 770 KB) was already there on main; splitting it is a load-time item for 43b if the table shows it matters.

## Polish items

- `disposeTree` still skips wisp `Points` (an old note in ARCHITECTURE's Fragile list); harmless but leaks on each quality change.
- The thigh box's reach is `THIGH_ROOM` plus a hair. If `pushOutOfThigh`'s reach ever grows, grow the box with it (noted in ARCHITECTURE).
- Once measured, record the before/after numbers for these five changes in milestone 43's table and in GAME_DESIGN.md's Known issues, and mark the matching ARCHITECTURE leads done.

## Merging next to the other three Dec 11 branches

Three other cloud threads ran at the same time, each on its own branch:

- **Crossover binding color** (`claude/remove-black-binding`): `GAME_DESIGN.md`, `src/style.css`, `src/ui/lockerMenu.ts`, `src/ui/phone.css`. Merges cleanly with this branch.
- **First-person tip** (`claude/project-thread-3vklvl`): `src/config.ts`, `src/main.ts`, `src/style.css`, `src/ui/hints.ts`, `src/ui/phone.css`. Merges cleanly with this branch.
- **Avalanche terrain gaps** (`claude/project-thread-dtzoea`): `ARCHITECTURE.md`, `src/config.ts`, `src/render/avalancheView.ts`, `tools/sim/crackDrape.ts`. **Conflicts in `ARCHITECTURE.md` only**: both branches edit neighbouring lines of the "Rendering: world and quality" Fragile list (that branch rewrites the "Avalanche look (M21)" line; this one rewrites the `disposeTree` line, adds the thigh-box line and changes the `SlalomView` sentence in the "Features, rails ..." line). Keep both sides' text. That branch also makes the avalanche crack and front use `litByPools`, so after merging, re-check night step 2 above with an avalanche running: the crack should light up from the headlamp at night and the `poolCount` guard should leave it unchanged by day.

This branch didn't touch the avalanche or terrain code.
