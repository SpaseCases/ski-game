# Polish pass: milestones 28 to 36

Planned 2026-11-19 from the user's polish list. Each milestone reads one code area once. Order: 28 → 36. 34 (snowballs) comes after 33 because both read the multiplayer code and 34 builds on the rifle's ray; 36 (mobile screens) goes last because it touches every screen the others change. Added to on 2026-11-28 (after milestone 28): new items in 31, 32 and 33, and milestones 34 to 36 (the old 33, snowballs, is now 34).

**How to start one:** in a fresh chat, type `Read docs/polish-milestones.md and complete milestone 28` (or 29, 30 and so on).

**For the session reading this:** do only the milestone named. Its section below is your full prompt; follow it as written, including its AskUserQuestion questions (ask them once you've reproduced or understood each item, and ask more if anything else comes up). The decisions listed next apply to every milestone. Read the files that section lists, not the other milestones' files. When the milestone is committed, mark it in the Status column of the table below (the commit hash, and "pushed" once I say to push).

Decided while planning (2026-11-19):
- **Saves across links: dropped.** The leaderboards and the marketplace are already shared by every link; nothing else is needed.
- **Avalanches:** 1 in 5 odds, and a 2-minute cooldown per spot.
- **Proving Ground:** you ride through the chairlift's control area and the house next to it (no collision).
- **Mirror across:** a live switch, like Mirror ends and Mirror sides.
- **Reports:** a design hidden a second time (after the 7-day auto-return) stays hidden for good, but stays in the dev's Hidden list, where it can still be brought back or removed by hand.
- **Pause menu:** too many options. Keep the riding ones up top and move the rest.
- **Snowballs:** auto-aim at the nearest rider.

Decided on 2026-11-28:
- **Open lobbies:** both an all-maps Lobbies list (a Lobbies button on the title screen, and in the pause menu) and the open lobby and rider counts on map select.
- **Mobile:** landscape only; held upright, a "turn your phone sideways" note shows. Controls aren't part of it (a controller covers that).
- **Y key:** chat keeps Y for everyone; dev flight moves to a free key.
- **Ski bottoms in the market:** with the skis standing up, each card shows the tops and the bases side by side.

| # | Milestone | Items | Worker deploy | Status |
|---|---|---|---|---|
| 28 | Camera and first person | inverted grab view, first-person switch turn, white dots on the boots, scope stopped stays stopped | no | 17a7bb5 + 2def066 (360 fix), pushed 2026-11-19 |
| 29 | Controls, settings and menus | inverted Switch steering, corner map in Settings, shorter pause menu, start on Low and step up | no | 9fcba95, pushed 2026-11-28 |
| 30 | Avalanches and Proving Ground collision | avalanche odds, chains and terrain gap; the lift control area and house | no | not started |
| 31 | Marketplace | skis vertical with tops and bases side by side, creator delete under 3 uses, false "offline" on upload, second hide stays, Market on the title | yes | not started |
| 32 | Editors and custom slots | Mirror across, delete a custom slot, a hex color picker | maybe (if the designs' data format changes) | not started |
| 33 | Multiplayer: lobbies and other riders | all-maps Lobbies list (title and pause), counts on map select, other riders on the corner map, no other riders in the Locker preview | yes (the lobby list) | 40c6ab4, abe8475, 32a0d9e, 6b6c37a, 1ba4af0, 822b39c on claude/m33-lobbies, PR 8, not merged (needs review; Worker deploy from the PC after merge) |
| 34 | Snowballs (multiplayer) | throw at the nearest rider, a hit ends their combo | yes (the room) | not started |
| 35 | Dev powers | aim the rifle with the mouse, fly down faster, flight off the chat's Y key | no | not started |
| 36 | Mobile screens | landscape phones and tablets: aspect ratio and sizing of the game, menus and HUD | no | not started |

---

## Milestone 28: Camera and first person

Start milestone 28 (Camera and first person) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state (`git log origin/main..main` for anything not pushed) and what the last milestone left.
* Read CLAUDE.md, ARCHITECTURE.md (Rendering: skier and camera in full: first person, the grab views, the rig's hands and boots, `setHidden`; Sim's Fragile list; Build: the obfuscation's `EXCLUDE` list) and these files: src/render/firstPerson.ts (the grab views: `grabLook`, `grabView`, `LEG_GRABS`), src/render/chaseCamera.ts, src/render/skierRig.ts (the boots, `setHidden`), src/render/skierPoses.ts and src/render/boardPoses.ts (only the grab poses), src/render/devPowers.ts, src/ui/devScope.ts, src/ui/devPowers.ts, src/sim/shot.ts, src/sim/flight.ts, and src/sim/skier.ts / main.ts only where the camera mode, the switch stance and the dev scope live. Don't explore the whole codebase.
* Record a baseline before editing src (the run.sh / jobs.txt / mkjobs.sh pattern into the scratchpad; rebuild mkjobs.sh from ARCHITECTURE.md's tool list if it's gone). Nothing here should change the sim for a non-dev rider, so every output must stay byte-identical.

The items:

1. **Grab view while inverted.** Holding a grab in first person while upside down (a flip, a cork), the view doesn't follow the skis; it just looks down (at the world, not at the skis). It should keep looking toward the skis through the rotation.
2. **First person, Switch to normal.** Rotating from Switch back to normal in first person, the camera goes wrong. Reproduce it first (Playwright: ride switch, turn around, screenshots through the turn) and tell me what you see before fixing.
3. **White dots on the boots** in first person. Find the cause (cracks between merged parts, a seam showing the snow through, z-fighting, the near plane) before fixing; screenshots before and after.
4. **Dev scope: stopped stays stopped.** Scoped in on the rifle while already stopped, the rider starts moving again. While scoped and stopped, they should stay put.

Ask me with AskUserQuestion, recommending one option each time, once you've reproduced each one. At least:

* Item 1: whether the view keeps looking at the skis all the way round the flip (even with the sky in view) or blends toward a gentler view while inverted; and whether board grabs behave the same.
* Item 2: what the turn should look like: the view turning with the body, how fast, and which way round.
* Item 4: how long "stay put" lasts: until unscoped, until a riding key is pressed, or pinned even on a steep slope.

Build: render fixes stay in src/render/; every new number in config.ts. Per-frame code outside src/sim/ and src/render/ goes on the obfuscation's EXCLUDE list. No allocation per frame.

Check: npm run build with zero errors; the baseline byte-identical; Playwright play-test of each item in first person on skis and on a board (screenshots before and after); the dev scope with a throwaway test nickname's hash (put back before committing); frame time on a production build (npm run preview, Low preset, CPU 4×); the embed; console clean.

Add milestone 28 to GAME_DESIGN.md's milestone list, update ARCHITECTURE.md where it changed, and commit on main. Do NOT push: pushing deploys, so ask me first. The docs/ folder stays untracked.

---

## Milestone 29: Controls, settings and menus

Start milestone 29 (Controls, settings and menus) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state (`git log origin/main..main`) and what milestone 28 left.
* Read CLAUDE.md, ARCHITECTURE.md (UI and core: settings.v1, the key bindings, the menus and padNav; Rendering: world and quality: the presets and Auto; Sim's Fragile list) and these files: src/core/input.ts, src/core/settings.ts, src/core/gamepad.ts, src/ui/settingsMenu.ts, src/ui/mainMenus.ts (`PauseScreen`), src/ui/menus.ts, src/ui/padNav.ts, src/ui/cornerMap.ts, src/render/autoQuality.ts, src/render/scene.ts (where a preset applies), config.ts (`quality`), src/sim/skier.ts only where steering input is read and the switch stance (`switchSpeed`, `sw`) is worked out, and main.ts only where settings apply, the corner map toggles (`settings.cornerMap`, the trail-map key) and the pause actions are wired. Don't explore the whole codebase.
* Record a baseline before editing src. With the new Switch setting off, every output stays byte-identical.

The items:

1. **Inverted controls when riding Switch:** a Settings option (off by default). Keyboard and controller.
2. **The corner map in Settings.** `settings.cornerMap` already exists and is saved, but only the trail-map key toggles it. Add it to the Settings screen; the key keeps working.
3. **A shorter pause menu.** It has 11 planks. Keep the riding ones up top (Resume, Respawn, Back to top, Trail map, Weather, and Lobby while in one) and move Map select, Leaderboards, Locker, Settings, Cheats and Main menu somewhere more compact. Keyboard, mouse and pad navigation all still work, and it fits 1366×768.
4. **Start on Low, then step up.** The game starts on the Low preset and moves up as frame time allows (today Auto starts from the saved rung, steps down when over budget, and tries one better next visit).

Ask me with AskUserQuestion, recommending one option each time. At least:

* Item 1: exactly what flips while riding switch (left and right steering only, or spins too; on the snow only, or in the air), and when it counts as switch (the same `switchSpeed` fade the grip uses, or a hard threshold).
* Item 3: a "More" plank that opens a second short screen, or the six as a compact row of small buttons under the main planks; with mockups (the preview field).
* Item 4: only when Quality is Auto, or always; step up live during the visit or only when a map loads (antialias can't change without a new renderer, so say which steps can happen live); whether the settled level is remembered for the next visit.

Build: every number in config.ts; settings stay readable when localStorage is blocked; no allocation per frame.

Check: npm run build with zero errors; the baseline byte-identical with the Switch option off; Playwright play-test of each item (switch steering on and off, the corner map toggled from Settings and from the key, the pause menu by keyboard, mouse and pad, the quality steps logged on a production build with Low preset and CPU 4×); storage blocked; the embed; console clean.

Add milestone 29 to GAME_DESIGN.md (the Controls, Menus and Settings sections too), update ARCHITECTURE.md, and commit on main. Do NOT push: ask me first. docs/ stays untracked.

---

## Milestone 30: Avalanches and Proving Ground collision

Start milestone 30 (Avalanches and Proving Ground collision) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 29 left.
* Use the map-authoring skill. Read CLAUDE.md, ARCHITECTURE.md (Sim, Maps, Rendering: world) and these files: src/sim/avalanche.ts, src/render/avalancheView.ts, src/render/terrainMesh.ts (wherever an avalanche touches the snow), config.ts (`avalanche`), tools/maps/freeride.ts (only its `avalanches` zones), src/sim/obstacles.ts, src/maps/decor.ts, src/maps/types.ts, src/render/chairlifts.ts (the stations' shapes), and tools/maps/proving.ts (the chairlift and the huts beside it). Don't explore the whole codebase.
* Record a baseline before editing src. Only Freeride's and Proving Ground's outputs may change; say which ones did and why.

The items:

1. **Avalanches start too often, several in a row.** Make the odds 1 in 5 (`chance` 0.2) and give each spot a 2-minute cooldown. `reload` is already 120 s per zone, so find out first why they still come back to back (neighbouring zones, a respawn rolling again, more than one roll per entry) and tell me before fixing.
2. **A weird gap in the terrain** after an avalanche. Find it with screenshots before fixing.
3. **Proving Ground:** you ride through the chairlift's control area and the house next to it. Give them collision matching what's drawn.

Ask me with AskUserQuestion, recommending one option each time, once you know the causes. At least:

* Whether zones next to each other share a cooldown.
* Whether other decor of the same kinds (huts, lift stations) on other maps also has no collision, and whether to fix those too or only Proving Ground's.

Build: every number in config.ts; the map's collision stays data (map JSON from its tools/maps generator), not hard-coded logic.

Check: npm run build with zero errors; the map tools (features.ts, face.ts, score.ts, sinks.ts) report no new crashes, misses or holes; the baseline byte-identical apart from those two maps; Playwright play-test riding into avalanche zones over and over (count the releases), the terrain after one (screenshots), and riding into the control area and the house from every side; frame time while an avalanche runs on a production build (Low, CPU 4×); the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push: ask me first. docs/ stays untracked.

---

## Milestone 31: Marketplace

Start milestone 31 (Marketplace) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 30 left.
* Read CLAUDE.md (the Worker and Firestore rules), ARCHITECTURE.md (Online in full, with its Fragile list; Build: the chunk list and the obfuscation) and these files: src/online/ (market.ts, marketRules.ts, api.ts, limits.ts, index.ts), worker/src/market.ts, worker/src/store.ts, worker/src/firestore.ts, worker/src/index.ts (the daily cron), worker/README.md, worker/wrangler.jsonc, src/ui/marketPanel.ts, src/ui/marketGlue.ts, src/ui/market.css, src/ui/skiThumb.ts, src/ui/mainMenus.ts (the title screen), src/ui/menus.ts. Don't explore the whole codebase.
* Record a baseline before editing src; the sim tools stay byte-identical.

The items:

1. **Skis vertical in the market,** not horizontal, with the tops and the bases side by side on each card so you can see the bottoms too.
2. **Creators can delete their own designs with fewer than 3 uses,** to cull duplicates.
3. **"Marketplace offline" shows while uploading, but then the upload works.** Find out why with the network list before fixing (`MARKET_OFFLINE_TEXT` in marketPanel.ts).
4. **A design hidden by reports, brought back by the 7-day auto-return, then hidden by reports again stays hidden for good.** It stays in the dev's Hidden list, where it can still be brought back or removed by hand. Designs hidden before this start with no strikes.
5. **A Market tab on the title screen.**

Ask me with AskUserQuestion, recommending one option each time. At least:

* Item 2: how the Worker knows you made it (a secret kept on the computer that uploaded it, saved with the game's other data, only a hash on the Worker), what happens to designs uploaded before this, and whether there's an "are you sure".
* Item 1: the card's layout (the pair standing tips up, tops beside bases, how big) and whether boards turn too; with a mockup.
* Item 5: where it sits on the title, and what the market shows with no map loaded (the menus' painted backdrop, or the Locker stage).

Build: test against the local Worker (`npm run dev` in worker/, its in-memory store) and `?boards=test`, never the real collections. The online code stays in its lazy chunk; the first load doesn't grow. limits.ts stays shared with the Worker. If a query changes, say whether Firestore needs a new index.

Check: npm run build with zero errors; the first load unchanged; no menu text in plain view in dist (grep); Playwright play-test of each item against the local Worker (upload with the network list open, delete your own at 0, 2 and 3 uses, the report, return and second report cycle run by hand); the Market from the title and from the Locker; offline (Worker stopped) still says so; storage blocked; the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push and do NOT deploy the Worker: both change the live game, so ask me first (the Worker by hand from worker/, `npm run deploy`, and Firestore indexes if any). docs/ stays untracked.

---

## Milestone 32: Editors and custom slots

Start milestone 32 (Editors and custom slots) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 31 left.
* Read CLAUDE.md, ARCHITECTURE.md (UI and core: the editors, the storage keys, the Locker) and these files: src/ui/skiEditor.ts (`toggleMirror`, side by side, `linked`), src/ui/paintGrid.ts, src/core/customSkis.ts, src/core/customWear.ts, src/ui/wearEditor.ts, src/ui/lockerMenu.ts (the custom slots row), src/core/skis.ts (`CUSTOM_SLOTS`), and for item 3 only where designs are packed: src/online/marketRules.ts, src/online/limits.ts, src/multiplayer/looks.ts, worker/src/market.ts (its checks). Don't explore the whole codebase.
* Record a baseline before editing src; the sim tools stay byte-identical.

The items:

1. **Mirror across** in the ski editor: a live switch beside Mirror ends and Mirror sides. While it's on, every stroke also paints the flipped spot on the other ski, so half a sun on the top of the right ski becomes a whole sun across the pair.
2. **Delete a design from a custom slot.**
3. **A hex color picker** in the cosmetic creators (the ski and board editor, and the jacket and pants editor): pick any color by its hex code, not only the editor palette. Saved slots store indices into `EDIT_PALETTE` today, so this changes what a slot saves. Check first how designs travel: the marketplace uploads (src/online/marketRules.ts, limits.ts, the Worker's checks) and the looks other riders see in multiplayer (src/multiplayer/looks.ts). If they carry palette indices, a hex color needs a format both the game and the Worker accept, with old designs still loading: tell me what has to change, since that means a Worker deploy.

Ask me with AskUserQuestion, recommending one option each time. At least:

* Item 1: how it goes with "Same on both" (they can't both be on: which wins), whether it also works on a board (across the board's two halves), its key.
* Item 2: whether deleting wipes the slot back to blank or removes it; an "are you sure"; jacket and pants slots too; what the rider wears if the deleted slot is on.
* Item 3: what the picker looks like (a hex box, the browser's color input, a hue and shade square), whether picked colors join a small row of recent colors, how many custom colors a design can hold, and (if the format changes) how the Worker and older saves handle it.

Build: every stroke still saves at once; storage blocked still works for the visit; any per-frame editor code stays on the obfuscation's EXCLUDE list.

Check: npm run build with zero errors; Playwright play-test (mirror across in side by side and one ski at a time, with Mirror ends and sides on and off; delete a slot that's worn and one that isn't, on skis, a board and the wear; hex colors typed and picked, saved, and if the format changed, uploaded to the local Worker and seen from another tab in a lobby); reload to check what was saved; storage blocked; the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push, and if the Worker changed do NOT deploy it: ask me first. docs/ stays untracked.

---

## Milestone 33: Multiplayer: lobbies and other riders

Start milestone 33 (Multiplayer: lobbies and other riders) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 32 left. Milestone 27 (multiplayer) is live; check whether the 2-Chromebook play test happened and what it found.
* Read CLAUDE.md (the Worker, the multiplayer chunk, the free plan's quota), ARCHITECTURE.md (Multiplayer in full, with its Fragile list; UI and core: the menus; Build: the chunk list and the first load) and these files: src/multiplayer/ (all of it, above all screens.ts, riders.ts, remote.ts, index.ts), worker/src/lobbies.ts, worker/src/index.ts (the routes), worker/src/room.ts only where a lobby reports itself, src/online/mpRules.ts, src/ui/mapSelect.ts (`onLobbies`), src/ui/mainMenus.ts (the title and `PauseScreen`; milestone 29 changed the pause menu), src/ui/cornerMap.ts, src/render/lockerStage.ts and src/ui/lockerMenu.ts only where the preview is shown, and main.ts only where these are wired. Don't explore the whole codebase.
* Record a baseline before editing src; riding alone, every output stays byte-identical.

The items:

1. **See what lobbies are open, everywhere.** Each map's lobby screen already lists its open lobbies once you pick the map. Add a Lobbies list of every open lobby on every map (its map, title and riders), reached by a Lobbies button on the title screen and from the pause menu. Picking one loads its map and joins.
2. **Open lobby and rider counts on map select,** per map.
3. **Other riders on the corner map,** in the lobby you're in.
4. **No other riders in the Locker's skin preview.** Opening the Locker while in a lobby, other riders show in the preview; they shouldn't.

Ask me with AskUserQuestion, recommending one option each time. At least:

* Items 1 and 2: how the list is fetched (one request to the Worker for every map's lobbies, or one per map) and how often it refreshes, within the free plan's daily quota; what a full lobby looks like in the list; private lobbies stay out.
* Item 1: where the button sits on the title, and whether map select's "Ride with others" switch stays.
* Item 3: how other riders look on the corner map (a dot in their jacket color, with their name or without), and whether the full trail map shows them too.

Build: the multiplayer code stays in its lazy chunk, which solo riding and the first load never fetch: the title's Lobbies button loads it only when pressed, and map select's counts fetch only what they need (say how, and what it adds to the first load: it should be nothing). The corner map's rider dots draw without allocating per frame (cornerMap.ts is on the obfuscation's EXCLUDE list). Test against the local Worker (`npm run dev` in worker/).

Check: npm run build with zero errors; the first load unchanged (chunk list, network list on the title); the baseline byte-identical riding alone; three Playwright tabs against the local Worker: open lobbies on two maps, the list from the title and from the pause menu, joining from it, the counts on map select, riders on the corner map, the Locker preview with others nearby; the Worker stopped (it says so in plain words); the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push and do NOT deploy the Worker: ask me first. docs/ stays untracked.

---

## Milestone 34: Snowballs (multiplayer)

Start milestone 34 (Snowballs) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 33 left (it changed the lobby list, the corner map and the Locker's riders).
* Read CLAUDE.md (the Worker, the multiplayer chunk), ARCHITECTURE.md (Multiplayer in full, with its Fragile list; Sim's Fragile list; the score) and these files: src/multiplayer/ (all of it), worker/src/room.ts, src/online/mpRules.ts, src/sim/score.ts (how a combo ends, without a bail), src/sim/shot.ts and src/render/devPowers.ts (the rifle's ray and hit, built so a hit can land on a rider), src/core/input.ts, src/core/settings.ts (bindings, padBindings), src/ui/controlsMenu.ts, src/ui/keyTester.ts, src/audio/synth.ts, src/render/snowFx.ts. Don't explore the whole codebase.
* Record a baseline before editing src; riding alone, every output stays byte-identical.

The item: **a key throws a snowball at the nearest rider** (auto-aim). A hit doesn't crash them, but it ends their combo.

Ask me with AskUserQuestion, recommending one option each time. At least:

* The key and controller button, and that Controls and the key tester show it only in a lobby (or always).
* The auto-aim: range, how far off ahead it looks, what happens with nobody in range (a throw straight ahead, or nothing).
* How often you can throw, whether a ball can miss (a rider who turns away), and how fast it flies.
* What a hit looks like for the one hit, the thrower and everyone else (a puff, a sound, "Hit by <name>"), and whether the thrower's own combo is touched.
* Who decides a hit: the thrower, the one hit, or the room (and what stops spam within the free plan's daily quota).

Build: the multiplayer code stays in its lazy chunk, which solo riding never fetches; the combo stop goes through score.ts without touching anything else in the sim; every number in config.ts; no allocation per frame (reuse vectors).

Check: npm run build with zero errors; the baseline byte-identical riding alone; with the local Worker (`npm run dev` in worker/), two Playwright tabs in one lobby: throws, hits, misses, a hit mid-combo, spam held to the limit; the quota message; leaving and rejoining; frame time on a production build (Low, CPU 4×); the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push and do NOT deploy the Worker: ask me first. docs/ stays untracked.

---

## Milestone 35: Dev powers

Start milestone 35 (Dev powers) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 34 left.
* Read CLAUDE.md (the no-mouse-look rule and its one exception), ARCHITECTURE.md (Sim's Fragile list: the flight phase; Rendering: skier and camera: first person and the scope; UI and core: the key bindings; Build: the obfuscation's EXCLUDE list and the dev chunk) and these files: src/core/devKeys.ts (`DEV_CODES`, `DEV_PADS`), src/core/devUnlock.ts, src/sim/flight.ts, src/sim/shot.ts, src/render/devPowers.ts, src/ui/devPowers.ts, src/ui/devScope.ts, src/core/pointerOrbit.ts (the click-and-drag orbit), src/core/input.ts (the `chat` binding on Y), config.ts (the flight and scope numbers), and main.ts only where the dev keys and the chat key are read. Don't explore the whole codebase.
* Record a baseline before editing src; without the dev unlock every output stays byte-identical.

The items:

1. **Aim the rifle with the mouse** while scoped.
2. **Fly down faster** in dev flight.
3. **Flight off the Y key.** Y opens the chat for everyone (milestone 27), and it also takes off for dev flight. Chat keeps Y; flight moves to a free key.

Ask me with AskUserQuestion, recommending one option each time. At least:

* Item 1: CLAUDE.md allows no mouse-look while just moving the mouse (and no pointer lock), except click-and-drag orbiting. Ask whether the scope aims by dragging (fits the rule) or follows the mouse while scoped (a dev-only exception to write into CLAUDE.md), how sensitive it is, and how the keys and the mouse share the aim.
* Item 2: how much faster (a top dive speed), and whether it's a harder dive on the same key or a key of its own.
* Item 3: the new key (free in every binding preset, on the keyboard and the controller), and that Controls shows it only to the dev, as now.

Build: only with the dev unlock; everyone else gets nothing new. Every number in config.ts. Per-frame scope code stays on the obfuscation's EXCLUDE list; no allocation per frame.

Check: npm run build with zero errors; the baseline byte-identical without the unlock; with a throwaway test nickname's hash (put back before committing): aiming with the mouse and the keys, diving fast to the snow on each kind of ground, the new flight key, Y opening the chat in a local lobby while flight stays on its own key; nothing new in Controls without the unlock; frame time scoped on a production build (Low, CPU 4×); the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push: ask me first. docs/ stays untracked.

---

## Milestone 36: Mobile screens

Start milestone 36 (Mobile screens) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what milestone 35 left.
* Read CLAUDE.md (the iframe and Fullscreen rules, the start gate), ARCHITECTURE.md (UI and core; Rendering: world and quality: the pixel ratio and Auto; Build: the first load) and these files: index.html (the viewport meta), src/boot.ts (the start screen), src/style.css (all of it), src/ui/market.css, src/ui/leaderboards.css, src/multiplayer/multiplayer.css, src/ui/menus.ts, src/ui/embed.ts (the Fullscreen and Open in new tab buttons), src/render/scene.ts and src/render/autoQuality.ts (the canvas size and pixel ratio), src/ui/cornerMap.ts, and main.ts only where the canvas resizes. Look at other UI files only when a screen needs it. Don't explore the whole codebase.
* Record a baseline before editing src (every sim output stays byte-identical), and baseline screenshots at 1366×768 of the screens listed under Check.

The item: **mobile friendly screens.** The game, the menus and the HUD fit landscape phones and tablets (the aspect ratio and the screen sizing), from a small phone (about 640×360 CSS px) up to a tablet, with nothing cut off, overlapping or too small to tap. Held upright, a "turn your phone sideways" note shows instead. Controls aren't part of it: a controller covers riding, and the menus already take taps as clicks. Desktop and the 1366×768 Chromebook look exactly as they do now.

Ask me with AskUserQuestion, recommending one option each time. At least:

* The smallest screen to support, and how the HUD (score, run, corner map, toasts, chat) shrinks on it.
* The screens that don't fit (likely the Locker, the editors, the market, Settings): scroll, stack or scale down; with mockups.
* The canvas on phones: a pixel ratio cap (high-density phone screens are costly), and whether Auto starts lower there.
* The notch and the browser bars: safe-area insets, the address bar changing the height (dynamic viewport units), and what the Fullscreen button does on phones that don't offer it (iPhones).
* Whether a phone with no controller gets a note on the title that riding needs one.

Build: CSS media queries and container sizes, no new dependency; nothing loads earlier than now (the start gate stays); the first load grows by a few kB of CSS at most; the obfuscation keeps the menu text hidden.

Check: npm run build with zero errors; Playwright at 640×360, 740×360, 844×390, 915×412, 1024×768 and 1366×768, plus upright 390×844 (the note), with screenshots of the title, map select, the pause menu, Settings, the Locker, both editors, the market, the leaderboards, the lobbies, the HUD while riding and the finish board; 1366×768 matching the baseline screenshots; touch emulation tapping through the menus; the embed at a phone size; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push: ask me first. docs/ stays untracked.
