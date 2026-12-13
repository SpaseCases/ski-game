# Optimization pass: handoff for the PC session

Three rounds: round 1 (the table below) speeds up code without changing the look; round 2 makes Low much leaner and adds a frame-time readout after Case said Low still stutters; round 3 (at the end, a separate PR, **not merged**) goes after hitches: other riders' models and shaders compiled mid-run.

**Merged to main on 2026-12-11 (PR 16) at Case's ask, before any play-test.** So the play-tests below happen on the live build, not on a branch: compare against `6b9c95a` (Milestone 42) when you need a before. If one change regresses, revert its own commit on main (each is listed below and none depends on another); round 2's Low values are tuning knobs in `config.ts`, so try adjusting before reverting.

Branch `claude/project-thread-yownw4`, from main at `6b9c95a` (Milestone 42), with main merged back in at `f96bdec`. Done in a cloud session on 2026-12-11 at Case's request ("Do an aggressive optimization pass ... leave something for the code to find for testing and polish"). The cloud browser can't run WebGL, so **none of this has been played or measured in a browser.** It was checked with `npm run build`, the sim and model tools and Node benches only. This note is the PC session's starting point; it works alongside milestone 43 in `docs/polish-milestones.md`, which stays the spec (its measuring table, hard lines and questions for Case still apply).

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
- ~~Low's far-tree band.~~ Gone in round 2: Low's view is now 200 m, inside `treeDetail` (220 m), so Low builds no far-tree stand-ins.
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

## Merging

The three other Dec 11 branches (crossover binding color, PR 13; first-person tip, PR 14; avalanche crack, PR 15) were merged to main while this one was in progress. Main (`f96bdec`) is now merged into this branch (`2d002e4`). The only conflict was `ARCHITECTURE.md`, resolved by keeping both sides: this branch's Low and Slalom lines, main's avalanche line, and on the HUD line this branch's obfuscation note with main's first-person tip note. PR 16 then merged cleanly.

The avalanche crack and front now use `litByPools`, so also check night step 2 above with an avalanche running: the crack should light up from the headlamp at night, and the `poolCount` guard should leave the day look unchanged.

This branch didn't touch the avalanche or terrain code.

## Round 2: the stutter on Low

Case, after round 1: "Even on low the game stutters and drops frames often", then "do it all" for a deeper round: a much leaner Low, hitch work and a frame-time readout. This round is also **unplayed and unmeasured**. Every `tools/sim` and `tools/model` output is still byte-identical to main's (rerun after these commits), `tsc` is clean and `npm run build` passes.

### What the hunt found

Checked in the code and in Node, not in a browser:

- No shadow maps anywhere, no `backdrop-filter` or other costly CSS, the HUD already writes the DOM only when a value changes, `matrixAutoUpdate` is off for the static scene, shader errors aren't checked in production, and the map load warms its shaders with `compileAsync`. So none of the usual hitch causes stood out.
- Terrain chunks build in about 0.14 ms each in Node (p90 0.16 ms, worst 1.25 ms), up to 3 a frame. Probably not the stutter.
- The render side of a frame allocated about 21 KB in a Node sampler, most of it boxed numbers in the jacket's thigh push (`pushOutOfThigh` and its callers in `skierRig.ts`) and `ChaseCamera.spot()`. Node has no pointer compression, so Chrome may allocate much less; the camera part is fixed, the rest needs a DevTools allocation profile before anyone rewrites the rig.
- **main.ts is obfuscated, and it holds the per-frame callbacks** (`step`, `render`, the HUD feed). Every property read there goes through the string-table decoder (`t(161)` and friends). The decoder caches, so each read is a function call and a lookup, not a decode, but there may be a few thousand a frame. See "Leads" below.

So the likeliest causes on a Chromebook are GPU fill (every pixel shaded at full size), draw calls and triangles, night lamps on every lit material, and garbage-collection pauses. Round 2 goes after all four.

### What changed

| Commit | Change | Why |
|---|---|---|
| `538d469` | **Low is much leaner** (`config.ts`): render scale 0.75 (`pixelRatio` 0.75, `pixelRatioFor` passes values under 1 through), view 240 → 200 m, fog starts at 55 m (was 70), haze ends at 200, decor density 0.35 → 0.25, snow particles 320 → 220 and spawn rate 0.5 → 0.4, ski tracks 64 → 48 points living 5 s (was 6), ridge spray range 90 → 60 m, falling flakes 520 → 360, multiplayer full riders 4 → 3 (near 60 → 50 m, name tags 8 → 6), and at most 5 light pools, the headlamp and the 4 nearest lamps (new `lights.maxBy`, `LightPools.setLimit`; Medium and High keep 10). Auto's ladder gets a new lowest rung, Low at 0.75 | 0.75 scale cuts the pixels shaded by about 44%; the rest cuts draws, triangles, per-frame particle work and the night pool loop. Case's "do it all" covers the visible change |
| `ebb5396` | `ChaseCamera.spot()` writes into one reused object | It allocated twice a frame |
| `ead3d3c` | **Frame-time readout**: the frame-rate number in the bottom-left corner now opens a detailed view when clicked (or with `?perf` in the address). It shows the average and 95th-percentile frame time, long frames over 33 ms and 50 ms in the last 10 s, the work and sim time of a frame (`loopTiming` in `core/loop.ts`, timed only while the view is open), draw calls, triangles, shader programs, JS heap and heap drops (Chrome's `performance.memory`), and a graph of the last 240 frames. Open or closed is saved (`parkLaps.perf.v1`) | So the stutter can be measured on the Chromebook itself, without DevTools |
| `0744c23` | `fps`, `scoreHud`, `scoreText`, `raceHud`, `runHud`, `toast` and `fade` join `obfuscate.js`'s `EXCLUDE` (minified, not obfuscated) | They run every frame; obfuscated, every property read costs a decoder call. CLAUDE.md's list of excluded modules isn't updated; do that when merging |
| `2d002e4` | Main merged in | See "Merging" |

Visible differences on Low, all on purpose: a softer, slightly blurrier picture (0.75 scale), fog closing in sooner, fewer trees and rocks, less spray and shorter tracks, fewer lamp pools at night (the nearest 5), fewer full riders in a lobby, and the Locker's preview drawn at the lower scale too. Medium and High are unchanged. A saved Auto level now lands one rung lower than before (the new rung shifts the indexes) and climbs back on its own.

### Play-test round 2 on the Chromebook

1. Open the production build with `?perf` (or click the frame-rate number). Ride Park on Low for a minute, then a heavy map (City or Freeride town), then a 15-bot lobby. Note the average, the 95th percentile, long frames over 33 and 50 ms, draws and triangles, on main and on this branch.
2. If the long-frame count stays high while the average is fine, it's hitches: watch the heap line. A heap drop lined up with a spike in the graph is a garbage-collection pause; take a DevTools allocation profile on the PC at 4× CPU slowdown.
3. Night: the headlamp and the 4 nearest lamp pools still draw; farther pools fade out sooner than on Medium (the fade ends where the first pool left out sits, so a pool should swap out already dark). Ride past a row of lamps and check that none pops on or off.
4. Check that the look at 0.75 is acceptable to Case. Text and HUD are HTML, so they stay sharp; only the 3D view is softer.
5. Auto: start on Auto and check it settles on a sensible rung on the Chromebook.

### Tuning knobs (all in `config.ts`)

- `quality.low.pixelRatio`: 0.75 now. 0.8 is sharper and costs about 14% more pixels; 0.67 is cheaper still but blurry.
- `quality.low.viewDistance` 200, `fogStart` 55, `decorDensity` 0.25.
- `lights.maxBy.low` 5.
- `multiplayer.draw.low` (`full` 3, `near` 50, `tags` 6).
- `snowFx` Low values (particles, rate, trackPoints, trackLife, ridgeRange, flakes).
- `quality.auto.rungs`: the new rung 0 is Low at 0.75.

### Leads for the PC

- **main.ts's obfuscation.** The per-frame callbacks live in main.ts, which `obfuscate.js` encodes (it's on Case's include list for core modules). To measure the cost: build once with `src/main.ts` in `EXCLUDE`, record the same 10 s ride in a DevTools trace on both builds, and compare the self time of the decoder function (a short function near the top of the main chunk that subtracts a constant and indexes a string array). If it matters, the choice is Case's: either exclude main.ts, or move the per-frame part of main.ts (`step`, `render`, the HUD feed) into a new excluded module so the menus and online code stay obfuscated. Don't change it without asking.
- **The thigh push's allocations**: confirm in a Chrome allocation profile before touching `pushOutOfThigh`; the round 1 thigh box already skips it for most points.
- Everything in "Left for the PC on purpose" above still stands.

## Round 3: hitches (PR from `claude/project-thread-yownw4`, not merged)

Case on 2026-12-11, after round 2 went live: "optimize more it's still lagging". Done in a cloud session on 2026-12-13 on top of main at `ca91203` (after the Christmas update, PR 17; the online fixes, PR 19; and the dev name lock, PR 18). **Unplayed and unmeasured in a browser**, like the rounds before: `tsc` is clean, `npm run build` passes, and no `tools/sim` or `tools/model` script imports the changed files, so their outputs can't change. **Nothing in this round changes the look on any quality level.**

### What the hunt found

Measured in Node (Freeride, Low preset settings), so treat the numbers as relative:

- **Other riders' models.** A full `SkierView` takes about 10 ms to build (median), 50 ms the first time, and up to 27 ms for a heavy look (hood, plaid, big ski). `RiderScene` built every new full rider in the same frame, so a lobby filling up, or three riders coming into range together, could stall one frame for 100 ms or more on a Chromebook (likely 3 to 5 times slower than this machine).
- **Shaders compiled at first sight.** The map-load warm (`compileAsync`) only visits visible objects (Three's `traverseVisible`). Hidden at that moment, and so compiled the first time they showed, mid-run: the avalanche crack and front (a Lambert DoubleSide material lit by the pools, never seen before a slide), the spray wisps and ski tracks, night lamp halos, the checkpoint marker, the dev model, the backdrop's night layer, and the riders' name tags (made only when the first rider shows). A first-time shader compile can take 50 to 300 ms on a Chromebook's GPU driver.
- **The sim** is not the cause: a step costs about 3 to 4 µs (median; p99 8 to 16 µs) on Freeride, Park and City.
- **Per-frame allocation** on the render side: about 40 KB a frame in Node, almost all boxed numbers (the thigh push in `skierRig.ts`, the snow spray's random numbers, Three's `lookAt`). No arrays or objects made per frame. Node has no pointer compression, so Chrome likely allocates less; left for a Chrome allocation profile (see Leads).
- **Texture uploads mid-run:** only name tags (256×64), when a name or away state changes. Small.
- **The Christmas decorations** (owned by the Christmas thread, not touched here): instanced, one draw per 320 m tile, about 92 triangles a decorated tree on Low, built at map load before the warm, no per-frame work on Low. The flurries add about 43 flakes on Low. Not a meaningful cost.
- **Terrain chunks** still make about 83 KB of new arrays and a GL buffer each, about 3 a second at speed. A lead (pooling), not done: it's fiddly and the gain is unproven.

### What changed

| Commit | Change | Why |
|---|---|---|
| `2bf69ab` | `RiderScene.frame` builds **at most one full rider view a frame**, the nearest waiting rider first; the rest draw as stand-ins until their turn, and a rider whose look changed keeps the old view until rebuilt. A spare `NameTag` is made up front and taken by the first rider that needs one | Spreads the 10 to 50 ms builds over frames instead of stacking them in one; the spare tag lets the map-load warm compile the tags' shader |
| `3dfde33` | `compileEverything` in `render/scene.ts`: the map-load warm (world and backdrop) shows every hidden non-light object, compiles, and hides them again. Lights are left alone, since turning one on changes every program's cache key | Moves those first-sight shader compiles behind "Loading" |

The only visible difference: when several riders come into range together, the farther ones show as stand-ins for a frame or two longer before their full model appears. Low, Medium and High look the same as before. Map loads may take a little longer (more shaders compiled up front).

### Play-test round 3 on the Chromebook

1. Open the production build with `?perf`. Join a busy lobby (or a 15-bot lobby) on Low and watch "long frames" in the first 10 s and when riders join or come into range. Compare against main.
2. Start a slide on Freeride (an avalanche zone) for the first time in a session: no hitch as the crack appears. Same for the first night lamp, the first spray, and the first checkpoint.
3. Check the console for shader errors after a map load (the warm now compiles more).
4. Time a map load on Freeride and City, before and after: it should be only a little slower.
5. In a lobby, change your look and check that other riders see the new look within a moment (the old view stays until the new one is built).

### Leads for the PC

- **Chrome allocation profile** at 4× CPU slowdown during a 10 s ride: if the heap drops in `?perf` line up with spikes, the boxed numbers in `pushOutOfThigh` and the snow spray are the place to start.
- **Terrain chunk pooling** (`terrainMesh.ts createChunk`): reuse a free chunk's arrays and buffer instead of making new ones. Only if the allocation profile points there.
- **The first carved rider**: a carved ski uses a morph target variant of the ski material; if the first carving rider still hitches, warm that variant too.
- **Auto quality steps** rebuild the decor and snow (one hitch per step). It doesn't oscillate, so it's a one-off; worth knowing when reading the `?perf` graph.
- Round 2's main.ts obfuscation lead still stands.

### Merging round 3

It's an ordinary PR against main (two code commits and this docs commit). Play-test it first, then merge with Case's OK. Nothing here needs the Worker deploy.
