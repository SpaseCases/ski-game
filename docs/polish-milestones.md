# Polish pass: milestones 28 to 68

## Cloud-built milestones waiting on review (added 2026-11-28)

Cloud sessions built milestones 30, 31, 32, 33 and 35, each on its own branch. Milestones 30, 31, 33 and 35 have open pull requests that aren't merged. None of them has been play-tested, since the cloud has no browser. **They are built, not finished:** each one is done only after the PC session reviews it, Case says OK, and it's merged. The branches for 30, 31, 33 and 35 all start from `74a5fd0`, today's main, and each one also edits this file's status row and GAME_DESIGN.md's milestone list. Older pull requests 3, 4 and 5 (from 2026-11-24, based on `8830941`) are listed after them.

### Review directions (for the PC session)

Take one pull request at a time, in the merge order below:

1. **Check out** its branch (`git fetch` first; `git switch <branch>`).
2. **Read it for bugs:** the whole diff against main (`git diff main...<branch>`), plus each changed file around the change. Check the rules in CLAUDE.md: Worker-only online access, lazy chunks, obfuscation's `EXCLUDE` list for per-frame code, no allocation per frame, every number in config.ts, and try/catch on storage.
3. **Play-test it in the browser:** Playwright (or the built-in browser) on `npm run dev`, plus a production build (`npm run build`, `npm run preview`) where frame time matters. Run the milestone's Check list (its section below) plus the "still needs play-testing" items listed here. Use the local Worker (`npm run dev` in worker/) and `?boards=test` for anything online, never the real collections. Check storage blocked, `embed-test.html` and the console every time. Run the sim baseline (byte-identical apart from what the PR says changes).
4. **Fix issues on that branch:** commit to the branch, not to main. Push the branch only if Case says to.
5. **Report to Case:** what was read, what was played and seen (with screenshots), what was fixed, what's still unchecked, and any choice that needs Case.
6. **Merge only after Case says OK:** one pull request at a time. Before merging, bring the branch up to date with main (merge main into it) and resolve the conflicts on the branch. For this file's status row, keep main's wording and mark the milestone with its merge commit. For GAME_DESIGN.md's milestone list, keep every entry in milestone order. Then build and run a quick play-test again. Then merge, and push only when Case says to: pushing deploys the game to Pages and Firebase.
7. **Deploy the Worker** after a merge that needs it (`cd worker && npm run deploy`), only with Case's OK, right after the push that carries it. Then mark the row here.

### Merge order

1. **PR 7, milestone 30:** it merges cleanly onto main, has no Worker change, and is mostly sim and maps code that no other pull request touches.
2. **PR 6, milestone 31,** then deploy the Worker.
3. **PR 8, milestone 33,** then deploy the Worker. It goes after 31 because both add a title button after Play, and it touches the most shared files (main.ts, style.css, config.ts, cornerMap.ts).
4. **PR 9, milestone 35:** small, and no Worker change.
5. **Milestone 32,** once its branch is on GitHub. Bring it up to date with main first: it changes the editors, and possibly how the market packs designs, which 31 changed.
6. **PR 3:** kept open as milestone 32's reference for the hex picker (Case, 2026-11-28; see 32's "Already built"); close it once 32 lands.
7. **PR 5:** close it; main already has the fix.
8. **PR 4:** closed 2026-11-29 once milestone 36 landed (f330c71); its branch is kept.

A trial merge of 30 → 31 → 33 → 35 into a scratch copy of main had no code conflicts, only the docs. With the docs merged by hand, the title reads Play, Lobbies, Locker, Market, Settings, Cheats, Leaderboards: check that the title still fits 1366×768, and ask Case about the button order.

### Milestone 30: avalanches and Proving Ground collision: reviewed and merged (2026-11-28)

- **Pull request:** PR 7, branch `claude/m30-avalanches`, commits `3a97d51` (odds and cooldown), `47bf68a` (crack drape), `07893c0` (collision), plus docs.
- **What was done:**
  - Freeride's avalanche zones overlap, so one descent rolled up to 4 zones at 1 in 2. Now the odds are 1 in 5 (`chance` 0.2), with one roll a pass, and a release quiets every zone touching it for 2 minutes (Case: "Share it").
  - The gap after a slide was the crack and front pieces floating up to 7.45 m over gullies. Each piece is now draped on the snow every 1.5 m.
  - Every map's lift stations and huts are solid, as the boxes they're drawn as (Case: "All maps"). Proving Ground's booth and wheel housing are solid, and you still ski in under the housing.
- **Main files changed:** src/sim/avalanche.ts, src/render/avalancheView.ts, src/sim/lift.ts (`stationObstacles`), src/sim/obstacles.ts (`boxObstacles`), src/maps/build.ts (lifts now built before obstacles), src/maps/decor.ts, src/config.ts (`avalanche`, `lift.housing` / `booth`, `obstacleBox`), tools/sim/avalanche.ts.
- **Known conflicts:**
  - Only docs (GAME_DESIGN.md, this file's status row).
  - config.ts is also edited by 33 and 35, but it merged cleanly in the trial.
  - `config.lift.housing` / `booth` must match `render/expressLift.ts station()` by hand.
- **Deploy:** push only. No Worker or Firestore change.
- **Still needs play-testing:**
  - Ride Freeride's North face over and over and count the releases (no two in a row).
  - Screenshots of the crack and the front on the snow across a gully and a rib.
  - Ride into the Proving Ground booth and housing from every side, and ski under the housing.
  - Freeride's lift stations and the huts on Big Air, Freeride, Proving Ground and Slalom.
  - Frame time while a slide runs, on a production build (Low, CPU 4×). The cloud measured all 12 zones at once at 0.38 ms on a desktop.
  - The embed and the console.

- **Review (2026-11-28, PC session):** no bugs found, nothing changed on the branch. Build clean; the sim baseline differs only in the avalanche tool and Freeride's fall-line runs (a hut near one start is now a box; the PR body said that tool was unchanged). Forced releases quiet their neighbours for 120 s, the 1-in-5 roll fired on the 2nd entry, then none in 10 more. Booths stop riders 3 to 5 m from their middle from 8 sides; riders still load at the mat and ski under the housing. Crack and front drape on the snow. All 12 slides at once cost about 0.3 ms a frame at CPU 4× (dev build). Map load unchanged, embed fine, console clean. Not checked: production frame time, storage blocked (untouched), Freeride's stations and huts one by one.

### Milestone 31: marketplace: reviewed and merged (2026-11-28)

- **Pull request:** PR 6, branch `claude/m31-marketplace`, one commit per item: `f28a312` (cards), `d14c47c` (creator delete), `a6376c6` (false offline), `693a493` (second hide stays), `9e732b6` (Market on the title), plus docs.
- **What was done:**
  - Skis and boards stand tips up, with tops and bases side by side, on narrower cards.
  - Creators can delete their own designs with fewer than 3 uses. "Yours" means the board name it was shared under; anyone who types that name can delete it too.
  - The false "Marketplace offline": `forget()` deleted up to 200 Cache API pages, which ran past Workers Free's 50 subrequests a request, so the Worker answered 502 after saving. Now it tracks at most 40 keys. This came from reading the code and wasn't reproduced locally.
  - A design hidden twice stays hidden (`strikes`; the dev can Bring back).
  - A Market plank on the title opens the Locker's Market tab.
- **Main files changed:** worker/src/market.ts (routes `POST /v1/market/delete` and `/v1/market/restore`, strikes, the cron's paging), worker/src/store.ts, worker/src/firestore.ts, src/online/market.ts, src/online/marketRules.ts, src/ui/marketPanel.ts, src/ui/marketGlue.ts (`paintUpright`), src/ui/marketSigns.ts, src/ui/market.css, src/ui/lockerMenu.ts, src/ui/mainMenus.ts (title only), src/main.ts.
- **Known conflicts:**
  - Docs (GAME_DESIGN.md, this file).
  - The title in src/ui/mainMenus.ts and src/main.ts with PR 8 (both add a button after Play). It merged cleanly in the trial, but check the order.
  - PR 3 conflicts with it in src/ui/market.css and src/ui/marketGlue.ts (both redo the market's ski art).
- **Deploy:** push, then the Worker (`cd worker && npm run deploy`). Delete, Bring back and the offline fix need it; without it, those routes answer 404. No Firestore index or rules change: the cron reuses the `hidden + hiddenAt` index. After deploying, check the Worker's Cloudflare logs around a share for subrequest errors.
- **Still needs play-testing:**
  - Against the local Worker:
    - an upload with the network list open;
    - deleting your own design at 0, 2 and 3 uses from the UI;
    - a report, then the return, then a second report.
  - The Market from the title and from the Locker.
  - The cards' look, on skis, boards and jackets.
  - The Worker stopped (it says offline).
  - Storage blocked, the embed and the console.

- **Review (2026-11-28, PC session):** no code bugs. Worker logic on MemoryStore with a moved clock: delete at 0/2 uses 200, 3 uses 409, wrong name 403, gone 404; first hide back after a week, second stays, Bring back keeps the strikes; 150 kept items ahead still let 15 back day 1 and 5 day 2. In the browser (local Worker, ?boards=test): the title Market opens the Market tab, Delete only on your own under 3 uses, the 3rd-use race says it stays, Report counts, a share through the Share sign answers 200; storage blocked and Worker stopped both behave. Fixed on the branch at Case's request: every card picture as tall as the upright skis (no space under jacket cards), garments and outfits fill it, and the grid packs densely (no holes beside two-column jacket cards). Not checked: the false-offline fix itself (wrangler dev has no subrequest limit; check the Cloudflare logs after the deploy). The title in the embed already overflowed on main and scrolls; the Market plank adds 58 px (revisit with PR 8).

### Milestone 32: editors and custom slots: not on GitHub (checked 2026-11-28)

- **Branch:** `claude/m32-editors`. As of 2026-11-28 it is **not on GitHub** (no branch, no pull request), so it can't be reviewed yet. The cloud session needs to push it and open a pull request.
- **What it should hold:** Mirror across in the ski editor; deleting a custom slot; a hex color picker in both editors. If the saved format changes, the Worker's checks and src/multiplayer/looks.ts change too, and that means a Worker deploy.
- **Known conflicts:** it overlaps PR 3, which also adds a hex color picker (src/ui/hexColors.ts, src/core/customSkis.ts, customWear.ts, the editors). If milestone 32's packing changed, it may also overlap milestone 31's market files.
- **Deploy:** the Worker, only if the designs' format changed.
- **Still needs play-testing:** all of its Check list in the milestone's section below.

- **Checked again (2026-11-28, PC session):** no commits for milestone 32 on any branch, local or on GitHub. Nothing to review until the cloud session pushes it. PR 3 has the only hex picker so far (see below).
- **Built on the PC (2026-11-29)** on `claude/m32-editors-pc` from main `7e721e4` (PR 11, not merged). The cloud build (PR 10, `claude/m32-editors`) arrived meanwhile; Case chose the PC build, so close PR 10 once 11 merges. Case's picks: Mirror across and Same on both, last one on wins, key A, skis only; Delete empties the slot after one "Sure?", worn slots go back to stock or plain; PR 3's box and 8 own colors a slot, with a shade square and hue strip of the game's own in place of the browser's picker; shared designs keep the exact hex. PR 3's core and editor code was ported (not merged) without its snapping and its market cards. Also fixed: other riders' painted skis and boards drew stock in a lobby (src/multiplayer/looks.ts `sentGraphics`).
- **Merged (2026-11-29):** PR 11 as `1042bbd`; the Worker deployed right after (version 8cf76796); PR 10 closed unmerged (its branch kept), PR 3 closed, PR 5 closed.

### Milestone 33: multiplayer lobbies and other riders: reviewed and merged (2026-11-28)

- **Pull request:** PR 8, branch `claude/m33-lobbies`. Commits:
  - `40c6ab4`: the Worker's every-map list;
  - `6b6c37a`: the Lobbies list;
  - `1ba4af0`: map select counts;
  - `abe8475`: riders on the corner map;
  - `32a0d9e`: the Locker preview;
  - `822b39c` and `f974517`: docs.
- **What was done:**
  - The Lobbies list (on the title after Play, and in the pause grid after Map select) shows every open lobby on every map, with its title, map, riders and ping. It refreshes every 30 s or on Refresh. Full lobbies are greyed, and private ones stay out.
  - Map select shows counts only while Ride with others is on. The game makes one every-map request every 30 s.
  - Other riders show on the corner map as jacket-color dots (with names on the full trail map).
  - The Locker preview hides other riders.
  - The Worker: each lobby also reports to `lobbies-all`, and `GET /v1/mp/lobbies` with no map returns every map's lobbies. With the old Worker, the game falls back to one request per map.
- **Main files changed:** worker/src/lobbies.ts, worker/src/room.ts, worker/src/index.ts, worker/test/mp.test.mjs, src/online/mpRules.ts, src/multiplayer/index.ts, src/multiplayer/screens.ts, src/multiplayer/multiplayer.css, src/ui/cornerMap.ts (a `Float32Array` of spots), src/ui/trailMap.ts, src/ui/mapSelect.ts, src/ui/mainMenus.ts, src/main.ts, src/style.css, src/config.ts.
- **Known conflicts:**
  - With PR 6: the title button after Play, in src/ui/mainMenus.ts and src/main.ts.
  - With PR 3 and PR 5: src/style.css.
  - With PR 7 and PR 9: src/config.ts.
  - With PR 4: src/main.ts.
  - Docs with every other pull request.
  - In the trial merge after 30 and 31, the code merged cleanly.
- **Deploy:** push, then the Worker (`cd worker && npm run deploy`).
- **Still needs play-testing:**
  - Three tabs against the local Worker:
    - lobbies open on two maps;
    - the list from the title and from the pause menu;
    - joining from it, and a full lobby;
    - the counts on map select;
    - riders on the corner map and the trail map;
    - the Locker preview with others nearby.
  - The first load unchanged (the multiplayer chunk isn't fetched until it's needed).
  - The Worker stopped (plain words).
  - The READS quota with a school's worth of polling.
  - Corner-map frame time on a production build.
  - The embed and the console.

- **Review (2026-11-28, PC session; not merged):**
  - **Code:** no bugs. Fixed on the branch: a doc comment in `trailMap.ts` left above the wrong function (`ac8be3e`). Every-map list costs one more Durable Object request per lobby report, and the map select counts ask every 30 s only while shown with Ride with others on.
  - **Checks:** build and Worker `tsc` clean; `npm run test:mp` 0 failures; sim outputs and images match main from before milestone 30 apart from file paths.
  - **Two browsers, local Worker:** map select counts ("1 open lobby · 1 rider"); the title's Lobbies list shows the lobby with its map, riders and ping (8 ms); picking it loads Freeride and joins; the other rider's dot on the corner map in their jacket color; the trail map's "Other riders" key; pause's Lobbies list says "You're here" and won't join; the Locker preview shows only you. The same with the second rider's storage blocked. Consoles clean.
  - **Worker stopped:** Lobbies says "Can't reach multiplayer. This network may block it."; map select says "Lobbies offline". The live Worker (before this PR) answers 400 to the no-map list, which is what turns on the PR's one-request-per-map fallback.
  - **The title (with PR 6):** 7 planks run 97 px past 1366×768, 198 px past a Chromebook browser window (1366×657) and past the embed. Main with 6 already overflows by 39 and 140. A proposal is on the local branch `claude/title-grid-proposal` (`a86cc0f`, on a trial merge of main into PR 8): Play stays a plank and the other six go in a 3-across grid of small buttons like pause's (milestone 29). It fits 1366×768, 1366×657, 1280×720 and the embed. Case picked the grid (2026-11-28): merged with PR 8, then asked for full-size planks again (the title scrolls on short windows), and for pause's Map select to join the riding planks so its grid is an even 3 × 2. Milestone 36 decides the title on phones.
  - **Not checked:** frame time with riders on the corner map on a production build; a full 16-rider lobby.
  - **Deploy after merging:** push, then the Worker (`cd worker && npm run deploy`).

### Milestone 35: dev powers: reviewed and merged (2026-11-28)

- **Pull request:** PR 9, branch `claude/project-thread-9z8t5a`, commits `689be42` (mouse aim), `96e2196` (faster dive), `24b6692` (flight on O), plus docs.
- **What was done:**
  - While scoped, the aim follows the mouse (no pointer lock; `movementX/Y` over the canvas). The cursor is hidden, and an edge turn applies within 16 px of the window's edge. CLAUDE.md gets a dev-only exception.
  - Down dives at 30 m/s, and Shift + Down (RT) at 70, mostly straight down. The landing glide sinks faster the higher you are.
  - Dev flight takes off on O (the controller keeps Y). Y opens only the chat.
  - Nobody without the dev unlock gets anything new.
- **Main files changed:** src/core/devKeys.ts (`DevMouse`, `DEV_CODES.fly` → `KeyO`), src/render/devPowers.ts, src/sim/flight.ts, src/ui/devScope.ts, src/ui/devPowers.ts, src/config.ts (`dev.scope.mouse`, `fastDive`, `diveAccel`, `diveForward`), CLAUDE.md.
- **Known conflicts:**
  - Docs: in the trial (after 30), ARCHITECTURE.md and GAME_DESIGN.md conflicted.
  - src/config.ts with 30 and 33, which merged cleanly.
  - CLAUDE.md's mouse rule changes: Case should confirm the wording.
- **Deploy:** push only. No Worker change.
- **Still needs play-testing:** with a throwaway test nickname's hash, put back before committing:
  - the mouse aim and the edge turn, and the keys and the mouse together;
  - `movementX` at Windows display scales other than 100%;
  - diving to the snow on each kind of ground;
  - O taking off;
  - Y opening the chat in a local lobby while O flies;
  - nothing new in Controls without the unlock;
  - scoped frame time on a production build (Low, CPU 4×);
  - the embed and the console.

- **Review (2026-11-28, PC session; not merged):**
  - **Code:** no bugs. The branch was brought up to main by a cloud session (`84f30d2`), so it already has 30 and 31.
  - **Checks:** build clean; every sim, map and model output identical to main except `tools/sim/flight.ts` (faster landings, 0 problems).
  - **Browser, throwaway dev nickname** (hash put back, nothing committed with it, the Worker's code check answered by the test):
    - O takes off; a dive sinks at 30 m/s, Shift + Down at 70.
    - From 187 m a dive reaches the snow in 6.9 s, 23 m ahead.
    - The landing glide from 141 m rides away after 7.5 s, 25 m ahead.
    - Scoped, the mouse aim keeps the point under the cursor: 200 px turns 5.2°, against 5.2° expected.
    - Held at the window's edge, the aim turns 40° in 2 s.
    - The cursor hides while scoped and comes back after.
    - In a lobby, Y opens the chat and doesn't fly.
    - Not the developer: O does nothing, the cursor stays, and the dev chunk never loads.
  - **Production build, Low, CPU 4×:** scoped with the mouse moving, p50 10.3 ms, p95 14.3, worst 17.3 (riding: 10.6, 14.7, 28.5); none over 33 ms.
  - **Not checked:** a real mouse at a Windows display scale (the PR's note on `movementX` in device pixels; `dev.scope.mouse` tunes it).
  - **Deploy after merging:** push only.

### Milestone 37: cosmetics: reviewed and merged (2026-11-29)

- **Pull request:** PR 12, branch `claude/project-thread-pce6sv`, from main at the merged M32 (PR 11); not merged, not play-tested (the cloud has no browser, Case's choice).
- **Case's asks (2026-11-29):** the hood is too big, sits badly on the jacket and doesn't take its patterns; the jacket's cuffs and pockets can't be colored (also in the custom design system); a new camo design; his own jacket, the Armada Grands 3L in So Faded, nearly one for one; a toggleable avy backpack in a main and a second color; the marketplace to show each design's author.
- **What was done:**
  - **Hood:** `render/skierRig.ts buildHood` (and `HOOD_PROFILE`, `HOOD`, `HOOD_SHELL`, `hoodCloth`, `buildHoodLining`, `buildHoodSeam`, `bothSides`, `hoodRoll`). About 2 cm over the helmet instead of 4, sitting into the collar, a small peak, a seam down the back, a lighter hem, two drawcords, a lining only round the opening (light grey on So Faded), and the jacket's pattern on it (stripes and plain in the jacket color, blocks in the second color, plaid by angle and height, painted designs and the prints from the body panel's squares). `buildFaceRim` now builds one side and mirrors it, which fixes the jagged triangles on one side of the opening. The head rebuilds when the jacket changes with the hood up, and in `repaintWear`.
  - **Jacket cuffs and pockets:** `WEAR_TRIMS.jacket` and `marketRules.ts WEAR_TRIM_COUNT.jacket` are 2 (the pants' format: `cells|trims|own`, so older slots load with no trims). `buildForearm` (cuffs), `buildTorso` (chest pocket) and `buildUpperArm` (sleeve pocket) read `Wear.trims`. The garment editor's Cuffs (C) and Pockets (O) now work on the jacket (`ui/wearEditor.ts`).
  - **Camo and So Faded:** `render/camo.ts printShades`, `PATTERNS` and `LOOK_PATTERNS` in `core/outfit.ts` (`ownColors`: So Faded ignores the Locker colors, which the Locker greys out and the second color hides), `wear()` in the rig, `customWear.ts fillStock`/`fillPrint` (the editor's Start from, exact colors as the slot's own), `lockerMenu.ts patternSwatch`, `online/look.ts`. So Faded also adds a second chest pocket and two chest zips. It's an approximation in the game's own colors and code, no Armada logos or art.
  - **Avy pack:** `Outfit.pack`, `packColor` (default Cherry), `packAccent` (default Coal), `PACK_PARTS`; `skierRig.ts buildPack` merged into the torso (no new draw call), rebuilt on a pack change; the Locker's Avy pack Off / On switch and two color rows; three characters appended to a look when it's on; the dev model on the back moves out by `SkierRig.packDepth` (`render/devPowers.ts`).
  - **Market author:** `ui/marketPanel.ts` and `ui/market.css` `.mk-author`: the "by name" was at the end of a one-line, cut-off description on narrow cards; it's its own line now. The Worker already sends the name: no Worker change.
- **Format changes (additive, Case asked for them):** the outfit gains `pack`, `packColor`, `packAccent` (older saves, looks and other games read none); a look gains three characters with the pack on (LOOK_FORMAT already allows 24); pattern ids `camo` and `faded` (an older game reads them as plain).
- **Worker deploy needed:** for a jacket share that colors its cuffs or pockets (`WEAR_TRIM_COUNT`), and an outfit share carrying one. The deployed Worker refuses those until `cd worker && npm run deploy`. Everything else works without it.
- **Checks run in the cloud:** `npm run build` clean; every sim output byte-identical to the baseline; budget: hood 6,818 → 7,114 triangles, worst stock look 9,208 (hood, plaid, big ski) → 9,504 for plaid, but the new prints use painted-garment faces, so the worst look is now So Faded with the hood and the big ski at 12,944 (a painted garment was already 12,908); the pack adds 304 and no draw call. Clearance: the hood's points inside the body 3,546 → 4,104 (helmet baseline 4,998); with the pack on 4,872 (the pack's top sits low so the hood clears it in a tuck).
- **Still needs play-testing (PC session):**
  - The hood from the front, three-quarter, side and back in a few jacket colors and each pattern, in the Locker and riding; nothing poking through the helmet or goggles.
  - So Faded next to photos of the real jacket; Camo in a few color pairs.
  - The pack in the Locker and riding, with the hood up and down, every grab and the tuck (arms and hood against it), on skis and a board; the dev rifle slung over it.
  - Jacket cuffs and pockets in the editor, saved, reloaded, shared to the market (`?boards=test`, local Worker) and used.
  - Market cards' author line at the narrowest card width; the leaderboard look with the pack.
  - Frame time on a production build at Low (CPU 4×); storage blocked; the embed; the console.
- **PC review (2026-11-29):** diff read; every sim output byte-identical; budget and clearance as the PR says; build clean (`skierView` 755 kB, over the 750 kB warning); hood, prints, pack and the jacket editor's Cuffs/Pockets seen in the gallery and Locker; storage blocked, the embed and the console clean. Fixed on the branch: a painted jacket's hood took its seam, hem and lining from the Locker jacket color (a red stripe down a So Faded design's hood): they now follow the hood squares' most common color (`skierRig.ts hoodMain`); far riders in So Faded drew in their Locker jacket color: `multiplayer/riders.ts farColor`. Left for Case: plaid on the hood reads as a zigzag from behind; Blocks' seam is the jacket color over the second-color hood; the chunk size. Still unchecked: first person, a remote rider in a lobby, the market's author line, a shared jacket with trims, frame time at Low CPU 4×.
- **Case's second look (2026-11-29):** "the backpack looks terrible": reworked longer (shoulders to the small of the back), shaped after a slim backcountry pack like his: rounded top, bottom panel in the second color, goggle-pocket zip, two board straps with buckles, side zips, haul loop, padded shoulder straps, sternum strap, thin waist belt; no airbag lid or trigger. 444 triangles (304 before), no draw call. Camo and So Faded are now the developer's (`devPattern`): hidden in the Locker and the editor's Start from without the dev unlock, so Case paints a slot from them and shares it on the marketplace. Seen in the gallery (`?pack=1`, every pose) and the Locker; the developer's view checked with the unlock forced on in the dev build (then put back). A design started from So Faded has no second chest pocket (that's the stock pattern's).
- **Case's third look (2026-11-29):** the waist belt clipped in and out of the jacket, and the shoulder straps clipped and didn't reach the pack. The straps are now swept ribbons on the chest shell (`shoulderStrap`, `ribbon`): out of the pack's face, over the shoulder clear of the collar and shoulder cap, down the chest in front of the pockets, then webbing round the ribs back to the pack's side (Case: "a connection between the bottom of the colored part of the strap and the pack itself"). The wrap-around belt is gone (the lower jacket moves with the hips, so nothing rigid can follow it); its ends sit stowed on the pack's sides. The pack is now 596 triangles, so the worst look is 13,540 (12,908 before milestone 37). Seen in the Locker turntable and every gallery pose with `?pack=1`.
- **Case's fourth look (2026-11-29):** "the bottom strap still clips through the jacket". Cause: the strap's points sat on the jacket's curve up to half a radian apart, so the straight pieces between them cut about 3 mm into the shell and came back out (and each flat strap's inner edge sank into the curve). Fixed: the webbing steps 0.12 rad round the ribs, every section faces along the shell's surface normal, extra clearance over the shell's top rim, and the padded ends and webbing moved up to 0.35 m (above the lower jacket's top ring, which never came out above 0.296 m in any pose). Every pack triangle sampled against the 18-sided shell, the collar and the shoulder caps: no point inside. The pack is 804 triangles; the worst look with it is 13,748 (12,908 before milestone 37).

### Older pull requests 3, 4 and 5 (2026-11-24, not part of a numbered milestone)

- **PR 5,** `claude/pause-lobby-fix`, "Lobby button only in a lobby": main already has this exact fix (`.plank[hidden]` in src/style.css, milestone 29, `9fcba95`). **Close it unmerged.**
- **PR 3,** `claude/cosmetics-polish`, "Cosmetics polish: hex colors in the editors, ski bottoms in the marketplace":
  - It does milestone 32's item 3 (the hex picker: new src/ui/hexColors.ts, src/core/customSkis.ts, customWear.ts, the editors, src/multiplayer/looks.ts) and milestone 31's item 1 (ski bottoms in the market: src/ui/marketGlue.ts, marketPanel.ts, market.css).
  - It conflicts with PR 6 in market.css and marketGlue.ts, and it duplicates milestone 32.
  - **Decided (2026-11-29):** milestone 32 took its box, its row of own colors and its save format (without the snapping); close it once 32 merges.
  - It may change what a saved design stores, so check old saves, the market and looks in a lobby.
- **PR 4,** `claude/phone-screens`, "Phones: fit the screen, a sideways sign, install and play offline": this is early milestone 36 work, plus an installable app and offline play.
  - New: src/ui/phone.css, src/ui/phone.ts, src/core/offline.ts (a service worker, on touch screens only), tools/vite/offline.js, public/manifest.webmanifest, the icons and tools/icons/icons.ts.
  - Changed: index.html (the viewport and the rotate sign), src/boot.ts, src/main.ts, firebase.json (`sw.js` with no cache), vite.config.ts.
  - The offline copy isn't in milestone 36's plan, and a service worker can keep serving a stale build: Case decides whether it stays.
  - In the trial merge after 30 to 35 it merged cleanly. Against main alone it conflicts in src/main.ts.
  - **Hold it** until milestone 36, then review it as that milestone's starting point: its sizes, the 1366×768 baseline unchanged, phones at the sizes in 36's Check list.
  - Its firebase.json change also applies to the five mirror sites.
- Also on GitHub, with no pull request: `claude/worker-deploy-workflow` (`38e8842`), a manual GitHub Actions workflow to deploy the Worker from a phone. CLAUDE.md says the Worker is deployed by hand and never by the workflow, and the workflow would need a Cloudflare token kept as a GitHub secret. It needs Case's decision before anything is done with it.
- **Review of 3, 4 and 5 and the workflow (2026-11-28, PC session; nothing merged or closed):**
  - **Trial merges onto main** (with 30 and 31 in): PR 3 conflicts in src/ui/market.css and src/ui/marketGlue.ts (its ski-bottom cards against milestone 31's); PR 4 in src/main.ts; PR 5 merges cleanly but only moves the same `.plank[hidden]` rule main has, so closing it loses nothing.
  - **PR 3 on its own branch, in the browser:** the ski editor's Hex box takes a code (`12a` becomes `#1122AA`, one of the 8 own colors); a bad code says how to type one; painting with it works; Share says "Your own hex colors share as the nearest palette colors" and the thumbnail shows the snapped color. Saves and the look saved under a board name keep the hex as a `/rrggbb` ending; the market and multiplayer get the nearest palette colors, so the Worker needs no change. Its ski-bottom half is superseded by milestone 31.
  - **PR 4 on its own branch:** phone sizes fit (844×390 sideways: the title in two columns, nothing scrolls; 390×844 upright: the "Turn your phone sideways" sign). The offline worker registers only on production builds, outside an embed, on a touch screen or the installed app, 8 s after the game starts. **Bug found and fixed on the branch (`ee1c380`):** offline, a tap on the start screen did nothing because the cached `main-*.js` and the modulepreload polyfill didn't match on a host that answers `Vary: Origin`; the worker now matches with `ignoreVary`. After the fix, offline reload: the title and map select load, no failed requests. A touch Chromebook in tablet mode counts as a phone (`pointer: coarse`) and gets the offline copy too.
  - **`claude/worker-deploy-workflow`:** manual only (`workflow_dispatch`), typecheck then `npm run deploy`, two repo secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). Sound, but it changes the "Worker by hand from the PC" rule: Case's call.
  - **The other remote branches** (`clever-wozniak-yep7cl`, `dev-powers-polish`, `gallant-euler-gkc7c0`, `mp-polish`, `sweet-tesla-cjfk3p`) are already in main: safe to delete when Case wants.

---

Planned 2026-11-19 from the user's polish list. Each milestone reads one code area once. Order: 28 → 37. 34 (snowballs) comes after 33 because both read the multiplayer code and 34 builds on the rifle's ray; 36 (mobile screens) goes last because it touches every screen the others change. Added to on 2026-11-28 (after milestone 28): new items in 31, 32 and 33, and milestones 34 to 36 (the old 33, snowballs, is now 34).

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

Decided on 2026-12-07 (milestones 38 to 41, Case's last round of small changes; one question round in the planning session):
- **Online is the default (38):** quick join. "Ride with others" starts on and is remembered; picking a map drops you straight into the busiest open lobby on it, or makes one. Off rides alone. The Lobbies lists (title and pause) stay.
- **Tracker (38):** a small line on the title screen for everyone: visitors today, all-time visits, riding now. Each browser counts once a day and nothing personal is sent; riding now counts everyone with the game open (a light check-in every 2 minutes).
- **Carving (39, 40):** in each custom ski slot. Start from a plain plank (or the ski's own shape) and carve its outline: the sides up to 40% narrower at any point, and the ends shorter, so the tip and tail shapes (round, pointed, square, swallowtail) come from carving the plank, not from presets. Symmetric carves both edges alike; off, the inside and outside edges are carved apart and the other ski is the mirror image. Tip and tail rocker are set apart (height and length), the same on both skis. The stats stay the ski type's whose slot it is; the shape changes only the look.
- **Binding color (41):** one color, picked in the Locker.
- **Deploy:** Case approved pushing and deploying the Worker for these milestones once each is built and checked: deploy the Worker first, then push main.

Decided on 2026-12-08 (milestones 42 and 43, round 4; Case: "This is the last major change, only bug fixes after this"):
- **After round 4, only bug fixes.** No new features unless Case asks for one by name.
- **Carving gets finer (42):** the Shape tab's knife makes fine details and round corners too hard. Build a pixel carver "or something else" that does them well (the session finds out whether the tool or the data's resolution is at fault, then offers designs). **Camber** joins the same milestone: it edits the same files and the same saved shape, so one format change and one Worker deploy cover both.
- **Optimization pass (43):** aggressive, to make the game run faster and smoother. It runs last, so it measures the finished game, and it changes nothing players can see without Case's OK.
- **Worker deployed 2026-12-08 (version c4e8ceb3)** with 8b822ce and 00b8525 from another session: the developer's Remove on leaderboard rows and changing the dev code from the title. Its tests (`npm test` and `test/dev.test.mjs`) passed against the local Worker first.
- **Deploy:** each milestone asks Case in its question round whether to deploy the Worker and push once it's built and checked (round 3's approval doesn't carry over).

Decided on 2026-12-22 (milestones 44 to 68, round 5; two question rounds in the planning session):
- **More features after all:** round 5 replaces "after round 4, only bug fixes".
- **Skins (hard rule):** nothing changes how current marketplace skins look. Round 5's rule 2 says exactly what is locked.
- **Cheats bug (44):** planned, not fixed on the spot, and paired with high cheat scores that never post. The cause is the Christmas snow, not other riders.
- **Weather (49 to 51):** no new tiles but Changing, an optional pick that drifts between weathers. Northern lights join Night, and the four existing weathers get better.
- **Moving parts (54, 55, 58):** clothes and trees. Not picked: swinging chairs and signs, and snow building up on gear.
- **Models (52, 53, 56, 57, 59, 60):** the rider, trees and nature, lifts and buildings. Not picked: park features. **No work on the City** (Case: "it sucks rn"); a rework would be its own plan.
- **UI (61 to 67):** Case left the direction and the screens to Claude: Mountain first, on every screen.
- **Presets:** the same look on every preset where possible, since school is getting MacBook Neos. The Chromebook floor in CLAUDE.md stays until Case says the Chromebooks are gone.
- **Duet:** 44 to 67 are written for cloud builds, with their questions answered; each still gets a PC check before merging.
- **Size:** Case asked for smaller visual milestones, so each has one job and one thing to look at.

| # | Milestone | Items | Worker deploy | Status |
|---|---|---|---|---|
| 28 | Camera and first person | inverted grab view, first-person switch turn, white dots on the boots, scope stopped stays stopped | no | 17a7bb5 + 2def066 (360 fix), pushed 2026-11-19 |
| 29 | Controls, settings and menus | inverted Switch steering, corner map in Settings, shorter pause menu, start on Low and step up | no | 9fcba95, pushed 2026-11-28 |
| 30 | Avalanches and Proving Ground collision | avalanche odds, chains and terrain gap; the lift control area and house | no | PR 7 merged, pushed 2026-11-28 (a7ceacb) |
| 31 | Marketplace | skis vertical with tops and bases side by side, creator delete under 3 uses, false "offline" on upload, second hide stays, Market on the title | yes | PR 6 merged, pushed 2026-11-28 (a7ceacb); Worker deployed (version 360bdea8) |
| 32 | Editors and custom slots | Mirror across, delete a custom slot, a hex color picker | yes (the market takes own hex colors) | PR 11 merged, pushed 2026-11-29 (1042bbd); Worker deployed (version 8cf76796); PRs 10 and 3 closed |
| 33 | Multiplayer: lobbies and other riders | all-maps Lobbies list (title and pause), counts on map select, other riders on the corner map, no other riders in the Locker preview | yes (the lobby list) | PR 8 merged with the title grid, pushed 2026-11-28 (1a5f5d3); Worker deployed (version e73c1e62) |
| 34 | Snowballs (multiplayer) | throw at the nearest rider, a hit ends their combo | yes (the room) | f0f4cbb, pushed 2026-11-29 (3fdea6d, run 46302310612); Worker deployed (version 48e6d343) |
| 35 | Dev powers | aim the rifle with the mouse, fly down faster, flight off the chat's Y key | no | PR 9 merged, pushed 2026-11-28 (1405356) |
| 36 | Mobile screens | landscape phones and tablets: aspect ratio and sizing of the game, menus and HUD | no | f330c71, pushed 2026-11-29 (run 46306971472); PR 4 closed |
| 37 | Cosmetics: the hood and other fixes | rework Hood up (Case: it looks terrible), plus Case's list: the jacket's cuffs and pockets colorable (Locker and custom designs), Camo and So Faded (the developer's, for the marketplace), a backcountry pack in two colors, the marketplace's author | yes (the market takes jacket trims) | PR 12 merged, pushed 2026-11-29 (2a7d462); Worker deployed (version e3e2a02d) |
| 38 | Online by default and the player tracker | quick join on picking a map, Ride with others on and remembered, a title line with visitors today, all-time visits and riding now | yes (the counter and check-ins) | e3bb678, pushed 2026-12-07; Worker deployed (version 28b19931) |
| 39 | Carved skis, part 1: the shape | a carved outline and rocker per custom ski slot: saved, drawn in 3D and flat, carried in looks, lobbies and the market | yes (the market and looks take the shape) | done 2026-12-08 (e865679 and the docs commit); Worker deployed (version 068b7169), pushed. The frame-time check was skipped at Case's word |
| 40 | Carved skis, part 2: the Shape tab | the carving tool in the ski editor: plank start, symmetric or not, ends and swallowtails, tip and tail rocker, the limits | no (unless 39 left it) | done 2026-12-08 (this commit); no Worker change. Frame-time checks skipped at Case's word |
| 41 | Binding color | the ski and snowboard bindings in a color picked in the Locker, seen by other riders | no (the Worker doesn't list the outfit's keys) | committed 2026-12-07 (bindings remodelled at Case's request) |
| 42 | Carving, part 3: a finer carver and camber | a pixel carver (or a better tool) for fine details and round corners, a finer saved shape if the data is the limit, and a camber option | yes (the shape's format and size limit) | done 2026-12-08 (c82b4f9, dce02da and the docs commit); Worker deployed (version 63ea1cec), pushed |
| 43 | Optimization pass | measure every map on a production build at Low and Auto, then cut frame time, hitches, load and menu time without changing the look | probably no | code merged to main (PRs 16 and 20, 2026-12-11 to 13); the measuring table was never filled, moved to 68 |
| 44 | Scores that count | ☁ build, 🖥 deploy. The Christmas snow marks every combo as cheated; cheat scores over 10,000,000 never post | yes (the limits) | items 1 to 4 done 2026-12-22; item 5 (resend unposted bests) left; Worker 8b1123ad deployed, pushed (5239f67) |
| 45 | The skin lock | ☁ cloud. A tool that proves skins never change; one shared wind | no | planned |
| 46 | Pictures without a browser | ☁ cloud. Lets Duet see its work; snow and model checks | no | planned |
| 47 | Snow shaded by shape | ☁ build, 🖥 check. Slopes, bumps and hollows show | no | planned |
| 48 | Sun, shadows, sparkle | ☁ build, 🖥 check. The sun stops bleaching the sky; long shadows, corduroy, glints | no | planned |
| 49 | Better weathers | ☁ build, 🖥 check. Bluebird, Overcast, Blizzard and Night improved | no | planned |
| 50 | Northern lights | ☁ build, 🖥 check. At Night | no | planned |
| 51 | Changing weather | ☁ build, 🖥 check. An optional pick that drifts between weathers | no | planned |
| 52 | A better head | ☁ build, 🖥 check. Hats, helmets, goggles, face | no | planned |
| 53 | Hands, boots, poles | ☁ build, 🖥 check. Rebuilt; painted parts locked | no | planned |
| 54 | Cloth in the wind | ☁ build, 🖥 check. Hem, sleeves and pants move with speed and gusts | no | planned |
| 55 | Straps and other riders | ☁ build, 🖥 check. Hood, straps and poms with spring; lobby riders too | no | planned |
| 56 | New trees | ☁ build, 🖥 check. Four pines, aspens, dead trees | no | planned |
| 57 | Rocks and logs | ☁ build, 🖥 check. Better rock, and things sit in the snow | no | planned |
| 58 | Trees that move | ☁ build, 🖥 check. Sway, and snow falling off branches | no | planned |
| 59 | Lifts | ☁ build, 🖥 check. Chairs, towers, stations | no | planned |
| 60 | The village | ☁ build, 🖥 check. Chalets, lodge, shops, huts; not the City | no | planned |
| 61 | UI: the new look | ☁ build, 🖥 check. Mountain first, shown on the pause menu; Case OKs it before 62 | no | planned |
| 62 | UI: title and map select | ☁ build, 🖥 check. Your rider in 3D on the title | no | planned |
| 63 | UI: HUD | ☁ build, 🖥 check | no | planned |
| 64 | UI: Locker | ☁ build, 🖥 check | no | planned |
| 65 | UI: editors and Market | ☁ build, 🖥 check | no | planned |
| 66 | UI: lobbies and boards | ☁ build, 🖥 check | no | planned |
| 67 | UI: settings, the rest, phones | ☁ build, 🖥 check | no | planned |
| 68 | Measure on real computers | 🖥 PC only. The frame-time table (also 43's), Chromebook and MacBook Neo | no | planned |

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

**Already built: PR 3** (branch `claude/cosmetics-polish`, `32aac9c`, built 2026-11-24 on an older main, not merged). It has a working hex picker for item 3. Use it as a starting point and a reference, not a spec: Case's answers to the questions below decide what's kept, and the questions are still asked (put its choices in the options, with their trade-offs).

* **What it does:** src/ui/hexColors.ts, under the palette in both editors: a Hex box (`12a` reads as `#1122aa`), the browser's color input and Add, then a row of the slot's own colors (`OWN_COLORS`, 8 a slot) after `EDIT_PALETTE`. A code that is a palette color picks that chip; with all 8 used, paint over one to free it.
* **Its save format:** a slot still stores palette indices; its own colors extend the slot's palette and save as a `/rrggbb…` ending on ski and board slots (src/core/customSkis.ts: `encode`, `paletteFrom`, `snapMap`), and the same way for the wear (src/core/customWear.ts). Old saves load unchanged.
* **How it travels:** market shares and multiplayer looks go "plain" (`slotText(gear, slot, true)`): each own color snapped to the nearest `EDIT_PALETTE` color, so the Worker needs no change, but a shared design loses its exact hex. The look saved under a board name keeps the ending (check the worst case against `SKIS_MAX`).
* **Tested 2026-11-28 on its own branch:** typing a code, short codes, the bad-code note, painting with it, the Share sign's "Your own hex colors share as the nearest palette colors". Not tested: the wear editor, a reload, storage blocked, a lobby.
* **Leave out:** its ski bottoms in the market (marketGlue.ts, marketPanel.ts, market.css). Milestone 31's upright cards with tops and bases already do that, and these files conflict.
* **How to use it:** read `git diff main...origin/claude/cosmetics-polish -- src/ui/hexColors.ts src/core src/ui/skiEditor.ts src/ui/wearEditor.ts src/multiplayer/looks.ts src/style.css`, then build item 3 on today's main, taking the parts that fit Case's answers (port them, don't merge the branch). Ask Case whether shared designs keep the exact hex (a market and Worker format change, then a Worker deploy) or snap as PR 3 does. Close PR 3 once this milestone lands.

Ask me with AskUserQuestion, recommending one option each time. At least:

* Item 1: how it goes with "Same on both" (they can't both be on: which wins), whether it also works on a board (across the board's two halves), its key.
* Item 2: whether deleting wipes the slot back to blank or removes it; an "are you sure"; jacket and pants slots too; what the rider wears if the deleted slot is on.
* Item 3: what the picker looks like (a hex box, the browser's color input, a hue and shade square), whether picked colors join a small row of recent colors, how many custom colors a design can hold, and (if the format changes) how the Worker and older saves handle it.

Build: every stroke still saves at once; storage blocked still works for the visit; any per-frame editor code stays on the obfuscation's EXCLUDE list.

Check: npm run build with zero errors; Playwright play-test (mirror across in side by side and one ski at a time, with Mirror ends and sides on and off; delete a slot that's worn and one that isn't, on skis, a board and the wear; hex colors typed and picked, saved, and if the format changed, uploaded to the local Worker and seen from another tab in a lobby); reload to check what was saved; storage blocked; the embed; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push, and if the Worker changed do NOT deploy it: ask me first. Mark its Status row in this file in the same commit.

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

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Do NOT push and do NOT deploy the Worker: ask me first. Mark its Status row in this file in the same commit.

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

**Already built: PR 4** (branch `claude/phone-screens`, `bec3bd8`, plus a fix from the 2026-11-28 review, `ee1c380`; built 2026-11-24 on an older main, not merged). It is early work on this milestone. Use it as a starting point and a reference, not a spec: Case's answers to the questions below decide what's kept, and the questions are still asked (put its choices in the options, with their trade-offs).

* **What it does:**
  * src/ui/phone.css: safe-area padding (index.html's viewport has `viewport-fit=cover`), tighter menus sideways, the title in two columns on a sideways phone, rules behind `(pointer: coarse)` and short heights.
  * src/ui/phone.ts: `isTouchScreen`, and `menuPadY`, which the Locker and both editors use to fit their grids.
  * src/boot.ts: "Tap" for "Click" on a touch screen, and the upright sign "Turn your phone sideways" with "Play upright anyway".
  * Small changes in src/ui/hints.ts, lockerMenu.ts, skiEditor.ts and wearEditor.ts.
* **Beyond this milestone's plan:** an installable app that plays offline: public/manifest.webmanifest and icons (tools/icons/icons.ts), tools/vite/offline.js writing dist/sw.js, src/core/offline.ts registering it, and firebase.json serving `sw.js` with no cache on all six sites. It registers only on a production build, outside an embed, on a touch screen or the installed app, 8 s after the game starts. Ask Case whether it stays. The review found that offline, a tap on the start screen did nothing (the cache needs `ignoreVary`, fixed in `ee1c380`).
* **Watch for:** a touch Chromebook in tablet mode counts as a phone (`pointer: coarse`), so it gets the phone layout and the offline copy. Check that the 1366×768 Chromebook look is unchanged with touch.
* **Tested 2026-11-28 on its own branch:** 844×390 (the title fits, no scroll), 390×844 (the sign), and the offline reload after the fix. Not tested: every other screen and size in Check, a real phone.
* **Out of date:** its two-column title came before milestone 33's title grid (Play, then a 3-across grid of small buttons): the desktop title is back to full-size planks (Case, 2026-11-28), so the phone title is milestone 36's own call. It conflicts with today's src/main.ts.
* **How to use it:** read `git diff main...origin/claude/phone-screens`, then build this milestone on today's main, taking the parts that fit Case's answers (port them, don't merge the branch). Close PR 4 once this milestone lands.

Ask me with AskUserQuestion, recommending one option each time. At least:

* The smallest screen to support, and how the HUD (score, run, corner map, toasts, chat) shrinks on it.
* The screens that don't fit (likely the Locker, the editors, the market, Settings): scroll, stack or scale down; with mockups.
* The canvas on phones: a pixel ratio cap (high-density phone screens are costly), and whether Auto starts lower there.
* The notch and the browser bars: safe-area insets, the address bar changing the height (dynamic viewport units), and what the Fullscreen button does on phones that don't offer it (iPhones).
* Whether a phone with no controller gets a note on the title that riding needs one.

Build: CSS media queries and container sizes, no new dependency; nothing loads earlier than now (the start gate stays); the first load grows by a few kB of CSS at most; the obfuscation keeps the menu text hidden.

Check: npm run build with zero errors; Playwright at 640×360, 740×360, 844×390, 915×412, 1024×768 and 1366×768, plus upright 390×844 (the note), with screenshots of the title, map select, the pause menu, Settings, the Locker, both editors, the market, the leaderboards, the lobbies, the HUD while riding and the finish board; 1366×768 matching the baseline screenshots; touch emulation tapping through the menus; the embed at a phone size; console clean.

Update GAME_DESIGN.md and ARCHITECTURE.md, and commit on main. Mark its Status row in this file in the same commit. Do NOT push: ask me first.

---

## Milestone 37: Cosmetics: the hood and other fixes

Added 2026-11-29 at Case's request: "add a small cosmetic milestone to fix the hood up decoration among other things, as the current hood up looks terrible". Small: one look, done well, plus whatever else Case lists.

Start milestone 37 (Cosmetics: the hood and other fixes) of the polish pass in docs/polish-milestones.md.

Before editing src:

* Check git state and what the milestones before it left (32 and 36 may change the Locker and the looks).
* Read CLAUDE.md (low-poly, flat-shaded, vertex colors, the triangle budget), ARCHITECTURE.md (Rendering: the skier model), the skill `.claude/skills/threejs-geometry` only if needed, and these files: src/render/skierRig.ts (`buildHood`, `HOOD_PROFILE`, `HOOD`, `HOOD_SHELL`, `buildFaceShell`, `buildFaceRim`, `buildHelmet` with `hooded`, `buildTorso`'s `hoodUp` (the rolled hood behind the neck when it's down), the head's `case 'hood'`, and the full-face helmet that shares the shell code), src/core/outfit.ts (the headwear list), src/ui/lockerMenu.ts (`ICONS.hood`, the tile drawing), src/online/look.ts (the hood in the small look drawing), src/poses.ts (the pose showcase's hood entries), and tools/model/budget.ts and tools/model/clearance.ts. Don't explore the whole codebase.
* Record a baseline before editing src: every sim output stays byte-identical, and tools/model/budget.ts's numbers for every look (the hood's triangles today).
* Take baseline screenshots of the hood (a bright jacket, say red) in the Locker preview and riding: front, three-quarter, side, back three-quarter, and in first person if it shows there. Freeze the rider first (teleport before each shot): on a slope the rider slides away between shots.

What's wrong with it now (seen 2026-11-28 in the dev build, red jacket):

* **Front:** the opening is small and deep, so the face is a dark tunnel. The goggles are half hidden, and the dark lining (half the jacket's shade) reads as a hole. It looks like a cowl, not a ski hood.
* **Shape:** a tall, smooth egg sitting straight on the shoulders, bigger than the helmet it covers, with no seam, peak or drawstring to read as a hood. Flat shading shows its rings as bands.
* **The opening's edge:** jagged dark triangles along one side of the rim (`buildFaceRim`). Check the winding of each side (`side` 1 and -1) and whether its lining faces in.
* **Where it meets the jacket:** it drops into the collar with no neck or join, so from the back it looks like a ball on the shoulders.

Item 1: **rework Hood up** so it reads as a ski jacket's hood pulled up over a helmet:

* a roomier opening that frames the goggles and gaiter (the goggles' lens and frame clearly visible from the front and three-quarter);
* a hood-shaped silhouette: close over the crown, a little peak or brim over the brow, fuller at the back of the head and tapering into the collar;
* detail that reads at riding distance in a few triangles: a seam or ridge over the top, the hem in a lighter shade, maybe drawstring ends;
* the lining only where you'd see it, not as a black hole;
* the jacket's pattern (stripes, blocks, plaid) colors it, or a solid jacket color: say which and why;
* no gaps or bad triangles from any angle, and nothing pokes through the helmet or the goggles (tools/model/clearance.ts).

Item 2: **other small cosmetic fixes**, from Case's list (ask for it first). Candidates seen while looking at the hood, for Case to pick or drop:

* the Hood up tile's icon in the Locker (`ICONS.hood`) to match the new shape;
* the small look drawing's hood (src/online/look.ts) on the leaderboards and the market;
* the hood down: the rolled hood behind the neck (`buildTorso`) is a plain flattened sphere;
* the other headwear looked fine at riding distance; check them up close in the Locker.

Ask me with AskUserQuestion, recommending one option each time, with mockups (screenshots of two or three shapes you've tried in the dev build):

* Item 2's list: which of the candidates, and what else.
* The hood's look: snug or roomy, with or without a brim, seam and drawstrings, and how deep the opening sits.
* The hood's colors: the jacket's pattern on it, or the plain jacket color with a lighter hem.
* Whether the hood down changes too.

Build:

* Low-poly and flat-shaded, vertex colors only. Stay within the skier's triangle budget: tools/model/budget.ts's worst look must not grow by more than a few hundred triangles; say the before and after.
* The rig builds the head once per outfit change, never per frame.
* The outfit's saved format doesn't change (`headwear: 'hood'` stays), so old saves, saved looks and multiplayer looks show the new hood with no Worker change. If anything does change the format, stop and ask me first.

Check:

* npm run build with zero errors; every sim output byte-identical; tools/model/budget.ts and clearance.ts clean.
* Screenshots of the new hood from the same angles as the baseline, in three jacket colors and with a pattern; the Locker preview; riding (chase camera and first person); a remote rider in a lobby (another tab) at the near and far detail levels.
* The Locker tile and the small look drawing if they changed; the pose showcase (poses.html) for the hood entries.
* The frame time on a production build at Low with CPU 4× looks the same as before.
* Storage blocked, the embed, console clean.

Update GAME_DESIGN.md (the Locker's headwear) and ARCHITECTURE.md if the head's parts move, and commit on main. Mark its Status row in this file in the same commit. Do NOT push: ask me first.

## Round 3: milestones 38 to 41 (planned 2026-12-07)

Case's last round of small changes, planned with one question round (the answers are in "Decided on 2026-12-07" above). Each milestone is its own session. **PC sessions only:** each asks questions, play-tests in a browser and deploys the Worker with its secret, none of which a cloud session can do (and this plan isn't pushed). **Order: one at a time, 38 → 41 → 39 → 40.** Each commits on main in this one folder, so two at once would pick up each other's half-done edits; run two side by side only from separate clones. 40 needs 39 merged. **Deploying, in this order:** `git pull --rebase`; `npm run build` and the Worker's `npm test` (in worker/); deploy the Worker from that tree (`cd worker && npm run deploy`), even when this milestone didn't change it, if an earlier one did and isn't deployed yet; then push main. That way the live Worker always has everything on main, and goes live before the game. Record the Worker version and the commit in the Status row.

## Milestone 38: Online by default and the player tracker

Model: Opus 5.5, medium (lobbies and the Worker). Start milestone 38 (Online by default and the player tracker) in docs/polish-milestones.md.

Before editing src:

* Check git state (no other round 3 milestone in progress in this folder).
* Read CLAUDE.md (the one online service, lazy chunks, nothing before the first input, obfuscation's `EXCLUDE`, localStorage in try/catch), ARCHITECTURE.md's "Multiplayer" and "Online leaderboards" sections (grep the heading, read the range), GAME_DESIGN.md milestone 27's budget paragraph (grep "rider-hours"), and these files: src/ui/mapSelect.ts (`others`, `setOthers`, `onLobbies`, `watchCounts`), src/main.ts (`mapSelect.onLobbies`, `loadMultiplayer`, `openAllLobbies`), src/multiplayer/index.ts (`everyLobby`, `lobbyCounts`, joining and making a lobby), src/multiplayer/screens.ts (`LobbyListScreen`), src/multiplayer/connection.ts (`lobbyApi`, `lobbyErrorText`), src/core/settings.ts, src/ui/mainMenus.ts (`TitleScreen`), src/online/api.ts, src/online/mpRules.ts, worker/src/index.ts, worker/src/lobbies.ts, worker/src/room.ts (`report`, the keep-alive), worker/wrangler.jsonc, worker/README.md.
* Record the sim baseline (every sim tool's output stays byte-identical) and run the Worker's tests (`npm test` in worker/) to have a clean start.

Item 1: **online by default, quick join.**

* "Ride with others" starts on and is remembered in settings.v1 (a save without the key reads as on). The map select's switch still turns it off, for good until turned on again.
* With it on, picking a map joins the busiest open lobby on that map that isn't full, or makes a new open lobby there if there's none, then rides at once: no lobby list in between. The Lobbies lists (title, pause) stay for picking a lobby by hand or typing a code.
* Blocked, offline, full today or the Worker down: ride alone on that map and say so in plain words (a toast), the way milestone 27 does. Never stop the player from riding.
* **A time cap:** if the lobby request or the socket hasn't answered within a few seconds (a number in config.ts), ride alone with the same toast. Online is everyone's default now, so a blocked or slow `workers.dev` on a school network must never stall picking a map.
* Two players making a lobby on an empty map at the same moment end up in two lobbies: say whether it's worth handling (for example the next quick join picks the busier one) and how.
* **The budget:** the free plan covers about 111 rider-hours online a day for everyone together (GAME_DESIGN.md milestone 27). With everyone online by default it will run out sooner. Measure it: how many requests an hour a rider costs alone in a lobby and with others. If a rider alone in a lobby still sends poses, send only keep-alives until someone else joins (nobody needs the poses), and give the before and after numbers.

Item 2: **the visitor and live-player tracker.**

* A small line on the title screen: visitors today, all-time visits, riding now (for example "12 riding now · 48 today · 3,120 all time"). Hidden, not an error, when the Worker can't be reached.
* **Visits:** each browser counts once a day: the game remembers the day it last counted (localStorage, in try/catch; with storage blocked it counts once a page load). Nothing personal is sent: no name, no id that lasts.
* **Riding now:** every open game checks in every 2 minutes while the tab is visible, with a random id made for that tab (never stored). The Worker counts the ids heard in the last 5 minutes. Players in a lobby count once.
* **On the Worker:** a small counter (a Durable Object such as `Stats`, which needs a new migration tag in wrangler.jsonc, or Firestore: pick one, say why). Rate-limit it like the other routes, and keep each request tiny. Give the budget: requests a day for a class of 30 for a whole school day, against the 100,000 Worker and 100,000 Durable Object requests a day.
* **Loading:** the client is part of the lazy online chunk, fetched after the first input like the leaderboards. Nothing loads or runs before the first input.

Ask me with AskUserQuestion, recommending one option each time:

* The title line's wording and place (a mockup: a screenshot of two places on the title).
* A quick-joined lobby's title when it's new (for example "Park lobby", or the board name's).
* What a rider alone in a lobby sends, if item 1's measurement shows it matters.

Check:

* `npm run build` with zero errors; the Worker's tests pass, with new ones for the counter and the check-ins; every sim output byte-identical.
* With the local Worker (`npm run dev` in worker/, `?boards=test` and the game's `?mpapi=`): quick join on an empty map makes a lobby; a second window joins the same one; a full lobby is skipped; the switch off rides alone and stays off after a reload; `?force=full` and `?force=down` ride alone with a plain note.
* The tracker: two windows count as riding now 2; a reload the same day doesn't add a visitor; a new day (change the remembered day) does; storage blocked works.
* The first load fetches nothing new before the first input (the network log). Embed, console clean.

Update GAME_DESIGN.md (milestone 38's entry: what was built), ARCHITECTURE.md (multiplayer and online) and CLAUDE.md's Stack line (what the Worker does now, and that the multiplayer chunk loads with map select by default), and commit on main. Mark its Status row in this file in the same commit. Then, approved by Case on 2026-12-07: deploy and push in the order under "Round 3" above (pull and rebase, build and test, deploy the Worker, push main).

**Result (2026-12-07, PC session, Opus 5.5):** built as planned. Case's answers: the tracker line under the title's description; a quick-joined new lobby is "<board name>'s lobby"; alone in a lobby only keep-alives (every 20 s); two lobbies made at once on an empty map aren't merged (later quick joins pick the fuller one). Checks: `npm run build` clean (a new 3.1 kB `stats` chunk, obfuscated: no plain "riding now" or route in dist); the Worker's `npm test` 70 checks pass (11 new for the tracker); all 86 sim tool outputs byte-identical (63 runs, 23 tools that refuse a map, same as before). Playwright against the local Worker, separate windows: quick join on an empty Jam Park made a lobby, a second window joined the same one; a full lobby (16 bots) skipped for a new one; `?mpforce=full` and `down` rode alone with "Multiplayer is full today. Riding alone still works." and "Multiplayer is down right now. Riding alone."; a Worker address that never answers gave up at 6.0 s with "Multiplayer didn't answer in time. Riding alone." while the map loaded; the switch off stays off after a reload. Alone: 0 poses and 1 keep-alive in 25 s; with another rider 50 poses in 10 s (riding and standing). Tracker: a reload the same day adds no visitor, a changed day adds one, a second window adds one riding now; storage blocked still shows the line and joins; embed fine; before the first input only `boot.ts` loads; console clean. Not checked: production frame time (no per-frame change but the alone check, a loop over the riders), real school network, two real Chromebooks.

## Milestone 39: Carved skis, part 1: the shape

Model: Opus 5.5, high (code-built geometry and save formats). Start milestone 39 (Carved skis, part 1: the shape) in docs/polish-milestones.md.

This part builds everything a carved ski needs except the editor (milestone 40): the shape's data, its limits, saving it, drawing it in 3D and flat, and carrying it wherever a custom slot goes. Test it with shapes set from the dev console (`window.parkLaps`), since the editor comes next.

Before editing src:

* Check git state (no other round 3 milestone in progress in this folder; 38 and 41 should be on main).
* Read CLAUDE.md, ARCHITECTURE.md's "Rendering: skier and camera" and "UI and core" parts about skis and custom slots (grep `customSkis`, `skiModel`), GAME_DESIGN.md milestones 12, 23 and 32 (grep the headings), and these files: src/core/skis.ts (`SkiModel`, `Rise`, `halfWidthAt`, `riseAt`, `aspectOf`, `drawSki`, `CUSTOM`, `skiGraphic`), src/core/customSkis.ts (`Slot`, `encode`, `parseSlot`, `lookSkisText`, `setCustomSkisText`), src/render/skiModel.ts (all of it), src/render/skierRig.ts (around `buildSkiGeometry`'s two calls near the end of the file), src/ui/skiThumb.ts, src/ui/lockerMenu.ts (the rack and `profilePath`), src/online/look.ts, src/online/marketRules.ts (`slotOk`, `SKI_GRIDS`), src/ui/marketGlue.ts, src/multiplayer/looks.ts (`PaintKit`, `sentGraphics`), worker/src/market.ts, tools/model/budget.ts.
* Record a baseline: every sim output byte-identical (the shape is looks only); tools/model/budget.ts's numbers; and a hash of `buildSkiGeometry`'s positions and colors for every stock graphic and every painted slot, which must not change for an uncarved ski.

What's decided (Case, 2026-12-07):

* A carved shape belongs to a custom ski slot, next to its paint. The slot stays in the ski type it was made from, and **the stats stay that type's**: the shape changes only the look. Uncarved slots and stock skis draw exactly as today.
* The shape starts from a **plank** (straight sides at the type's widest half width, square ends) or from the ski type's own outline. From there:
  * **the sides** can be carved in, each point down to 60% of its starting width at most (40% off), and nothing under the boots;
  * **the ends** can be carved shorter, along the whole end, so a round, pointed, square or swallowtail tip or tail is just a carved end (Case: "the tail and tip shapes come because you can carve the shape of the planks into that"). Propose how deep an end may be cut (a swallowtail's notch needs more than a rounded corner; 15 cm is a starting point) and put the number in config.ts;
  * **symmetric or not:** symmetric, both edges of a ski are alike; off, the inside and outside edges are carved apart. Either way the other ski is the mirror image, so the inside edges match;
  * **rocker:** the tip and the tail each get their own rocker (where it starts and how high, from flat to twice the stock ski's height), the same on both skis.
* Every limit is a number in config.ts.

Case's answers at the start (2026-12-07): the ends may be cut **25 cm** deep; the plank is the type's **widest point**, and the sides' 60% limit is measured **from the plank** whichever start is picked; each rocker goes up to **twice the type's taller stock end** (Park 24, Big 26, Carving 11 cm), so Carving's flat tail can rocker; game versions from before the update draw a carved ski **uncarved, in its stock outline**. Decided in the session: the sides squeeze the painted columns (as the stock sidecuts do), and only the end cuts take cells away; under the binding (toe piece to brake) a side can't be carved narrower than the type's own stock outline there, and no rocker starts under it.

Build:

* **The data:** a shape per slot, for example edge depths at stations along the ski (inside and outside), an end cut at points across each end (tip and tail), and the two rockers. Store it in a way old games and old saves ignore: a separate key next to customSkis.v1's slots, not a change to the slot's text, which older games, the Worker's `slotOk` and the market reject if it grows a part. Read it back with every value clamped to the limits.
* **3D:** `buildSkiGeometry` takes the slot's outline. The painted grid keeps its rows and columns and bends with the outline (a cell carved off is gone). Rows that stay straight across can still merge runs of one color; rows near a carved end can't (a merged face there would leave gaps). No T-junction cracks, no flipped or zero-size faces showing, the sidewalls and ends closed. Built once per outfit change, never per frame. Give the triangle count before and after for the worst case (a swallowtail with both edges carved) against tools/model/budget.ts.
* **Flat:** `drawSki` (the Locker's rack, the editor's strip, market cards, the small look drawings) draws the carved outline, the same shape as the 3D ski.
* **Everywhere a slot goes:** saved on this computer; in the look saved under a board name; in a lobby (other riders see your carved skis); on the market (a shared ski design brings its shape). The Worker's market and look checks need to take the shape: say what changes there, with its size limit.
* **Dev hook:** a way to set a slot's shape from the console for checking (and for milestone 40 to test against).

Ask me with AskUserQuestion, recommending one option each time:

* How deep the ends may be cut (with a screenshot of a swallowtail at two depths).
* Whether a plank's width is the type's widest point or something else (screenshots).
* Anything in the format that would change what old looks or old market items show.

Check:

* `npm run build` with zero errors; every sim output byte-identical; the geometry hashes of uncarved skis unchanged; tools/model/budget.ts within budget.
* Screenshots (Locker preview and riding, chase and first person) of four shapes set from the console: a plank, a deep sidecut, an asymmetric shape and a swallowtail with big tip rocker, close up from the side, above and below. Look for gaps, flicker and bad faces.
* A carved slot survives a reload, storage blocked (for the visit), a saved look loaded back, a market share and take (`?boards=test`, local Worker), and a second window in a lobby.
* The frame time on a production build at Low with CPU 4× looks the same with a full lobby of carved skis. Embed, console clean.

Update GAME_DESIGN.md (milestone 39's entry) and ARCHITECTURE.md (the skis, the formats, what's fragile), and commit on main. Mark its Status row in this file in the same commit. Then, approved by Case on 2026-12-07: deploy and push in the order under "Round 3" above (pull and rebase, build and test, deploy the Worker, push main). Write what milestone 40 needs to know (the data's shape, the dev hook, the limits) into milestone 40's section below.

**Result (2026-12-07/08, PC sessions, Opus 5.5):** built as planned with Case's answers above. Checks: `npm run build` clean; every sim output byte-identical; every uncarved and stock ski hashes the same (`tools/model/skiHash.ts`); worst-case triangles per ski (swallowtail, both edges) Park 516 → 792, Big 1,352 → 1,980, Carving 1,078 → 1,282, inside `budget.ts`; the four presets drawn with `tools/dev/carveShot.ts` (first session); checked on 2026-12-08 against the local Worker with `?boards=test`, through the game's own modules: a carved slot survives a reload, a saved look loaded back restores it exactly, a market share and take brings it into another slot exactly, and a lobby rider's skis built from their saved look (`multiplayer/looks.ts paintedLook`) carry the same shape; Worker tests 91 ok (`worker/test/shape.test.mjs` new). **Not checked:** blocked storage, and two real windows in a lobby (the socket carries only the name and outfit, unchanged). **Skipped:** the frame-time check with a lobby of carved skis (Case, 2026-12-08: not needed). Details in GAME_DESIGN.md's milestone 39 entry and ARCHITECTURE.md's "Carved skis (M39)".

## Milestone 40: Carved skis, part 2: the Shape tab

Model: Sonnet 5.5, high (editor UI on top of 39's data). Start milestone 40 (Carved skis, part 2: the Shape tab) in docs/polish-milestones.md, only after milestone 39 is merged on main.

Before editing src:

* Check that milestone 39's commit is on main and read its notes in this section (added by 39).
* **From milestone 39 (2026-12-08):** the shape is `core/skis.ts SkiShape`, typed arrays edited in place like the paint: `inside` and `outside` (65 stations, tail first, depth in hundredths of the plank's half width; with `symmetric` the outside copies the inside), `tipCut` and `tailCut` (9 points across, outside edge first, in half centimeters; symmetric mirrors each across its middle), and `tipStart`, `tipHeight`, `tailStart`, `tailHeight` (0 to `SHAPE_STEPS` - 1 = 50). Get a slot's with `customShape(gear, slot)` (null = uncarved), set or clear with `setCustomShape(gear, slot, shape | null)`, start one with `startShape(gear, 'plank' | 'stock')`; always pass edits through `clampShape(model, shape)`. The limits for drawing the faint lines: `sideLimit(model, k)` per station (it is shallower under the binding), `cutLimit()`, `rockerRange(model, end)` (`startMin`, `startMax`, `heightMax`). The flat outline: `carvedOutline(model, shape, side)` with `carvedWidths`, `carvedEnd`, `carvedRise` (the side view); `drawSki` already draws a carved graphic. Saving: `skiShapes.v1` is written with the slots by `customSkis.ts`'s save; `setCustomShape` doesn't save: after a stroke call `saveCustom(gear)` and set `skisDirty` as painting does (main's `carve` hook shows the order), since the shape is mutated in place like the cells. Undo needs the shape in the editor's `Snapshot`. Numbers: `config.ts carve` (`sideMax` 0.4, `endMax` 0.25 m, `bindingToe` 0.3, `bindingHeel` 0.345, `rockerMax` 2, `rockerEndGap` 0.05). Dev hook: `parkLaps.carve('swallowtail')` (or `plank`, `sidecut`, `asymmetric`, shape text, null) and `parkLaps.carveText()`. Nothing left open from 39 for the editor; boards are never carved.
* Read CLAUDE.md, ARCHITECTURE.md's ski editor notes (grep `skiEditor`), and these files: src/ui/skiEditor.ts (by range: the class's fields, `open`, `onKey`, `listenPointer`, `layout`, `drawShape`, `sync`, and the undo `Snapshot`), src/ui/paintGrid.ts, src/ui/menus.ts (`EDITOR_PAD_KEYS`, the hints), src/ui/padNav.ts, src/core/customSkis.ts (39's shape functions), src/core/skis.ts (39's outline), src/render/lockerStage.ts.

Build a **Shape** tab in the ski editor of each custom ski slot (not on boards), next to painting:

* **Start:** "Plank" or "This ski's shape" (39's two starts), with a confirm when it would throw away carving.
* **The carving tool:** drag along an edge (or an end) of the ski drawn large to carve it in, like a knife: a brush size, carving only inward, never past the limits (the outline stops at the limit and shows it, for example a faint line where the most you can carve sits). The ends carve the same way, so a rounded, pointed or swallowtail end is drawn by hand. Keyboard: a cursor that runs along the outline and keys to carve in and put back. Controller: the same through the pad's editor keys.
* **Symmetric** on or off (both edges alike, or inside and outside apart; the other ski always mirrored).
* **Rocker:** tip and tail, each a length and a height, with the side view drawn under the top view.
* **Undo** (the editor's own), and **Reset shape**.
* The 3D skis turning beside the tools rebuild when a stroke ends (like painting); the flat drawing follows live.
* Painting still works on a carved ski: cells carved off are shown as gone.

Ask me with AskUserQuestion, recommending one option each time, with screenshots:

* The Shape tab's layout (two mockups).
* How the carving brush feels: its sizes, and whether it carves a smooth curve or straight cuts.
* Anything 39 left open.

Check:

* `npm run build` with zero errors; every sim output byte-identical.
* Carve a plank into a twin tip, a pointed tip with a swallowtail, and an asymmetric ski, by mouse, keyboard and controller (the pad tester's fake pad if no pad), and screenshot each in the editor, the Locker and riding.
* The limits hold: carving past them does nothing; undo and reset work; the shape saves after every stroke and survives a reload.
* Per-frame editor work measured on a production build at CPU 4× (the editor's drag must not miss frames: ARCHITECTURE.md's note on milestone 23's lag). Mobile landscape and 1366×768 fit. Embed, console clean.

Update GAME_DESIGN.md (milestone 40's entry and the ski editor's description) and ARCHITECTURE.md, and commit on main. Mark its Status row in this file in the same commit. Then, approved by Case on 2026-12-07: deploy and push in the order under "Round 3" above (the Worker only if it changed since its last deploy).

**Result (2026-12-08, PC session, Opus 5.5):** built with Case's picks (stacked views, a knife that follows the pointer, Carve / Put back buttons, rocker sliders); details in GAME_DESIGN.md's milestone 40 entry and ARCHITECTURE.md's "Shape tab (M40)". Checks: `npm run build` clean; no sim file changed. In the browser (dev, 1366×657): a plank carved by mouse along the outside edge and at the tip (both edges move with Symmetric; the tip notch mirrors); keys carve and put back at the cursor, the limit holds at 40 hundredths; Undo brings the shape back exactly; the shape saves to `skiShapes.v1`; the rocker sliders move the side view; the pad's A (Enter) carves and Y (X) switches to Put back; the Paint grid shades a swallowtail's cut cells; console clean. **Not checked:** a real controller, a reload after carving in the tab itself (the save is the same `saveCustom` as painting, checked in 39), the production frame time (skipped at Case's word), mobile landscape. **Known:** the keyboard cursor runs round the outline, so → moves left along the inside edge; Put back stops at the plank, not at whichever start was picked (the start isn't saved).

## Milestone 41: Binding color

Model: Sonnet 5.5, medium (a small Locker addition). Start milestone 41 (Binding color) in docs/polish-milestones.md.

Before editing src:

* Check git state (no other round 3 milestone in progress in this folder; 38 should be on main).
* Read CLAUDE.md, ARCHITECTURE.md's Locker and outfit notes (grep `outfit.v1`), GAME_DESIGN.md milestone 37's pack colors (the last outfit colors added, the model to copy), and these files: src/core/outfit.ts (`COLOR_PARTS`, `PACK_PARTS`, the defaults and the reader), src/render/skierRig.ts (`FIXED.binding`, `FIXED.boardBinding`, the boot and binding builders near the end of the file), src/ui/lockerMenu.ts (`paintRow`), src/online/look.ts, src/online/marketRules.ts (what an outfit may carry), worker/src/market.ts, src/multiplayer/looks.ts, src/online/limits.ts (`OUTFIT_MAX`).

Build:

* A **Bindings** color in the Locker's outfit colors, used for the ski bindings (toe, heel and plate) and the snowboard's bindings (highback and straps; the ratchets can stay dark). Default: today's colors, so nobody's look changes until they pick one.
* Saved in outfit.v1 as a new key that older saves don't have (read as the default) and older games ignore. Carried in saved looks, lobbies (other riders see it) and market outfits. If the Worker's market or look checks list the outfit's keys, they take the new one (a Worker change).
* The rig rebuilds the bindings once per outfit change, never per frame.

Ask me with AskUserQuestion, recommending one option each time:

* Whether the ratchets and buckles follow the color or stay dark (screenshots of both).
* Where the row sits in the Locker (after the boots is the obvious place).

Check:

* `npm run build` with zero errors; every sim output byte-identical; tools/model/budget.ts unchanged.
* Screenshots: skis and the snowboard in the Locker preview and riding, in three colors; an old save loads with today's colors; a saved look and a market outfit (`?boards=test`, local Worker) carry it; a second window in a lobby shows it.
* Storage blocked, embed, console clean.

Update GAME_DESIGN.md (milestone 41's entry and the Locker's colors) and ARCHITECTURE.md, and commit on main. Mark its Status row in this file in the same commit. Then, approved by Case on 2026-12-07: deploy and push in the order under "Round 3" above (pull and rebase, build and test, deploy the Worker, push main).

**Result (2026-12-07, PC session):** built. Case's answers: the Bindings row after Boots; buckles and ratchets stay silver; and "redo the model", so both bindings were rebuilt from parts (see GAME_DESIGN.md milestone 41). Checks: `npm run build` clean; all 16 tools/sim outputs byte-identical; tools/model clearance, boardBody, boardReach and skis byte-identical; budget: skis +288 and board +840 triangles a rider, no new draw calls (worst look 14,036). Locker: the row picks, saves to outfit.v1 and is reached by the arrow keys. An old save reads as stock; a saved look and a market outfit (`readOutfitData`) keep the color; lobbies read the outfit through `outfitFrom`. No Worker file changed, so no Worker deploy. A screenshot-only review found no flicker; its notes (the board's front read as one block, the ski heel tower too big) were fixed. Not checked: two real windows in a lobby with the local Worker, a production frame-time trace, and the lifted back foot in the board's foot push (it carries its binding off the board, as before, now a bigger one).

## Round 4: milestones 42 and 43 (planned 2026-12-08, the last major change)

Case's final round: after it, only bug fixes. The decisions are under "Decided on 2026-12-08" above. **PC sessions only**, the same as round 3: each asks questions, play-tests in a browser and may deploy the Worker. **Order: 42, then 43**, one at a time on main in this folder. 43 measures the game 42 leaves, and both edit this file, GAME_DESIGN.md and ARCHITECTURE.md. **Deploying,** once Case says yes in the question round, in the same order as round 3: `git pull --rebase`; `npm run build` and the Worker's tests (`npm test` in worker/ with `npm run dev` running there; `test/dev.test.mjs` too if the Worker's dev routes changed); deploy the Worker from that tree (`cd worker && npm run deploy`) if it changed since c4e8ceb3; then push main. Record the Worker version and the commit in the Status row, then post the patch notes to Basecamp (CLAUDE.md, "Basecamp patch notes").

## Milestone 42: Carving, part 3: a finer carver and camber

Model: Opus 5.5, high (an editor tool, the saved format and the ski's geometry). Start milestone 42 (Carving, part 3: a finer carver and camber) in docs/polish-milestones.md.

Case (2026-12-08): "Make a pixel carver or something else for the ski carving, because it is really hard to do fine details and round corners", and "add a camber option to the ski shape editor".

Before editing src:

* Check git state: no other milestone in progress in this folder; 40's commit and 00b8525 on main.
* Read CLAUDE.md, ARCHITECTURE.md's "Shape tab (M40)" and the ski formats (grep `skiShapes.v1`, `SkiShape`), GAME_DESIGN.md's milestone 39 and 40 entries (grep "carved skis"), and these files: src/ui/shapeTab.ts (936 lines: by range), src/ui/skiEditor.ts (by range: the tab switch, `onKey`, `listenPointer`, `layout`, the undo `Snapshot`), src/ui/paintGrid.ts, src/ui/menus.ts (`EDITOR_PAD_KEYS`, the hints), src/core/skis.ts (`SkiShape`, `SHAPE_STATIONS`, `SHAPE_STEPS`, `sideLimit`, `cutLimit`, `rockerRange`, the outline and rocker functions, `drawSki`), src/core/customSkis.ts (the shape functions and how `skiShapes.v1` is written and read), src/render/skiModel.ts, src/config.ts (`carve`), src/online/marketRules.ts (`shapeOk`, `SKI_GRIDS`), worker/src/market.ts, worker/test/shape.test.mjs, tools/model/skiHash.ts, tools/model/budget.ts, tools/dev/carveShot.ts.
* Record a baseline: every sim output byte-identical (the shape is looks only); `skiHash.ts` for every stock graphic, every painted uncarved slot and the four `carveShot` presets; `budget.ts`'s numbers.

Item 1: **find out what makes fine work hard.** With today's knife, try a round tip corner (about a 4 cm radius), a small notch, and a smooth taper, by mouse and keys. Then work out what the data can hold for each ski type: 65 stations along the ski (how many cm apart), 9 points across each end, depths in hundredths of the half width, end cuts in half centimeters. Say whether it's the tool (brush width, pointer precision, how large the ski is drawn), the data (too few points, so a round corner can't exist however it's drawn), or both. This sets how big items 2 and 3 are.

Item 2: **a carver for fine details and round corners.** Offer Case designs as mockups (screenshots) and recommend one, for example:

* **A pixel carver** (Case's idea): the ski drawn large as a grid of small squares, with zoom onto the tip and the tail. Click or drag removes squares from the outside in and puts them back. There are no holes, so the outline stays one piece. A Smooth switch turns the square steps into a smooth outline on the 3D ski and the flat drawings.
* **Shape tools on today's knife:** a round-corner tool (pick a corner, drag its radius), a straight cut between two points, a smaller brush, a smoothing brush that evens out bumps, and zoom.
* **Both:** pixels for detail, plus the round-corner tool.

Whatever is picked: it works by mouse, keys (a cursor and keys to carve and put back) and controller (the pad's editor keys); carving stops at the limits and shows them; Symmetric and the mirrored other ski still work; the editor's Undo and Reset shape cover it; the flat drawing follows live, and the 3D skis rebuild when a stroke ends. It fits 1366×768 and landscape phones. A drag never misses frames on a production build at CPU 4× (ARCHITECTURE.md's note on milestone 23's lag; add the new module to `obfuscate.js`'s `EXCLUDE` if it runs per frame).

Item 3: **a finer saved shape, only if item 1 shows the data is the limit.** For example more stations, more points across each end, or the outline stored as a width per few millimeters. The rules:

* Shapes saved in 39's format still load and look the same (converted when read).
* Older games still draw a carved ski uncarved (39's decision). Older games must not crash or draw garbage on the new format, so keep it under a key or field they ignore.
* The look and market size limit (`shapeOk`, at most 400 characters today) grows only as far as the worst case needs, with the Worker's checks and tests to match.
* The triangle count of the worst case at the new resolution, against `budget.ts`. No cracks, flipped or zero-size faces, and the sidewalls and ends stay closed.
* `skiHash.ts` stays the same for every uncarved slot and stock graphic.

Item 4: **camber.** A camber control in the Shape tab: how high the ski arches under the binding between its two contact points (where the rockers start), from flat up to a limit in config.ts (propose one; real skis arch a few millimeters, and the game may show more). The side view shows it. It is looks only, like rocker: the stats stay the ski type's. It's saved in the shape, so it goes wherever the shape goes (this computer, saved looks, lobbies, the market), and older games ignore it. The arch must not float the boots or push the ends into the snow: say how (for example the binding plate stays put and the contact points stay on the snow), and check it with tools/model's clearance tool. The geometry is built once per outfit change, never per frame.

Ask me with AskUserQuestion, after item 1, recommending one option each time:

* The carver's design (item 2's mockups), and whether today's knife stays beside it.
* Pixel steps or a smooth outline on the 3D ski (screenshots of a round corner both ways).
* Camber: how high it may go, whether reverse camber (a dip under the foot) is in too, and how it looks while riding (the same arch always, or pressed flat on the snow).
* Deploying the Worker and pushing main once it's built and checked (recommend yes).

Check:

* `npm run build` with zero errors; every sim output byte-identical; `skiHash.ts` unchanged for uncarved and stock skis; 39's presets look the same; `budget.ts` within budget; the Worker's tests pass, with new ones for the format and camber.
* Carve a 4 cm round tip corner, a fine swallowtail notch and an asymmetric ski with camber, by mouse, keys and controller (the pad tester's fake pad if no pad), and screenshot each in the editor, the Locker and riding (chase and first person), close up from the side, above and below. A screenshot-only review by a subagent: gaps, flicker, bad faces, boots floating or sunk.
* The limits hold; undo and reset work; the shape survives a reload, a saved look loaded back, a market share and take (`?boards=test`, the local Worker), and a second window in a lobby. A shape saved before this milestone loads the same.
* The editor's drag on a production build at CPU 4× doesn't miss frames. 1366×768 and landscape phone fit. Embed, console clean.

Update GAME_DESIGN.md (milestone 42's entry and the ski editor's description), ARCHITECTURE.md (the Shape tab, the format, what's fragile) and `worker/README.md` if the Worker changed, and commit on main. Mark its Status row in this file in the same commit. Then deploy and push as Case answered, in the order under "Round 4" above. Write anything milestone 43 should measure (for example the new carver's per-frame cost) into its section below.

**Progress (2026-12-08).** Case's answers: Both (knife kept, plus Pixels and a Round-corner tool, zoom on tip and tail); a smooth outline (the pixel grid is only the editing view); camber up to 2 cm both ways (reverse too), pressed flat on the snow, arched in the air and in the editor; deploy and push yes. Item 1: both the data and the tool limited fine work (65 stations 2.75 cm apart, 9 points across, 5 mm end cuts; the 3D builder put corners only at the paint grid). Commit 1 (data, 3D, camber, Worker): the shape is 4× finer (257 stations, 33 points across, end cuts in millimeters, a camber letter), saved as `skiShapes.v2` with `+` text old games refuse (they draw it uncarved); v1 shapes convert exactly. `skiModel.ts` builds the outline by refining it to 0.8 mm (0.5 mm at the ends), clipping cells along the cut ends, capped at `CONFIG.carve.triangleCap` (2,600) by loosening; camber is a morph target, influence 0 on the snow, `airWeight` in the air, 1 in the ski editor. Commit 2: the carver UI (Tool: Knife, Pixels, Round corner; View: Whole, Tip, Tail; the Camber slider; pad LB zoom, RB tool).

**Checked (2026-12-08):** build clean; all 16 sim outputs byte-identical; `skiHash.ts` unchanged for uncarved and stock skis, every carved shape closed (no open or doubled edges), `budget.ts` and `clearance.ts` unchanged; the Worker's tests pass (local Worker), with new v2 and camber cases; by mouse (synthetic pointer events) a 4 cm round tip corner, a pixel notch 2 squares wide and 2.8 cm deep, and camber at the most, then Undo; by keys a round corner grown from the cursor; a market share and take round-trips the shape exactly (local Worker); a riding jump on Park arches the ski (influence 0 → 1 in about 0.1 s) and lands it flat; screenshots reviewed by a Sonnet subagent (no gaps, flicker or sunk ends; it found the corners a little faceted from close up, about 12 straight pieces on a 4 cm corner); production build: the Shape tab's redraw while dragging is about 2.5 ms of a frame on this PC (Pixels, zoomed), so about 10 ms at 4× CPU; embed loads, console clean. Not done: CPU 4× throttling itself (the DevTools MCP didn't connect), a real gamepad, a second window in a lobby (lobby riders read the shape through the same `shapeFromText`), and Case's own look at the carver.

## Milestone 43: Optimization pass

Model: Opus 5.5, high (performance across the render, the UI and the online code). Start milestone 43 (Optimization pass) in docs/polish-milestones.md, only after 42 is on main.

Case (2026-12-08): "Do an aggressive optimization pass to make it run faster and smoother." Aggressive here means any change to the code that keeps the game looking and playing the same. Anything players would see goes to Case first.

Before editing src:

* Check git state: 42 on main, nothing else in progress in this folder.
* Read CLAUDE.md (the performance rules, the hard constraints and the obfuscation notes: `obfuscate.js`'s `EXCLUDE` must cover every module that runs per frame), ARCHITECTURE.md's "The big picture" and "One frame", "Rendering: world and quality" (all of its **Fragile** list), "Rendering: skier and camera" and "Multiplayer" (grep each heading, read the range), GAME_DESIGN.md's "Measured in milestone 8" table and "Known issues" (grep), and the game-design skill's `performance.md`. Then read only the files the measurements point at, by range. src/main.ts (1,840 lines) and src/render/skierRig.ts (3,088) are big.
* Record the baselines every change is checked against: every tools/sim output byte-identical, tools/model's outputs, and screenshots of each map from the same spots (parallax-threejs checkpoint per map).

Step 1: **measure, before changing anything.** On the production build (`npm run build`, then `npm run preview`: obfuscation changes the costs), a 1366×657 window, CPU slowed 4×, at Low and at Auto:

* Riding: the same scripted ride through the dev hook on every map (Park, Jam Park, Freeride summit and town, Slalom, Big Air, City, Proving Ground) in bluebird, plus night and blizzard on two maps. For each: frame CPU median, 95th percentile and worst; long frames (over 16.7 ms and over 33 ms) a minute; draw calls, triangles and shader programs; GC pauses; GPU time by timer queries where the browser gives them. Use Chrome DevTools traces for the worst spots.
* Hitches: a respawn after a crash, terrain chunk streaming at speed, an Auto step, an avalanche, the first open of each menu, joining a lobby, and a full lobby (15 bots, carved and painted skis). This also covers the frame-time checks 39 and 40 skipped.
* Loading: bytes and time to the title, from the first input to riding, and each map's load time.
* Menus and editors: opening the Locker, the ski editor (painting and the Shape tab), the market and the lobby list.

Write the table into this section (the same format as milestone 8's), with the worst offenders first.

From milestone 42, also measure: the Shape tab's redraw while dragging on a Chromebook-class CPU (about 2.5 ms a frame on the PC, zoomed with Pixels); a carved ski's 3D build (`skiModel.ts buildCarvedSki`: Park about 2.5 ms a ski on the PC, Big about 11 ms, so about 25 ms for a pair at each stroke end, and for every carved rider joining a lobby; mirroring the left ski for the right would halve it); a full lobby of carved skis (up to about 2,300 triangles a ski, 3,700 for the busiest Big shape, against 516 to 1,352 uncarved); and whether the camber's morph target adds shader programs (a cambered foot and an uncambered one are different variants of the same material).

Step 2: **fix the biggest costs first**, each measured alone (before and after) and committed alone, so a fix that doesn't pay can be dropped. Leads from ARCHITECTURE.md and GAME_DESIGN.md to check against the measurements, not a to-do list:

* `SlalomView` re-uploads every instance matrix every frame.
* An Auto step-down's `setQuality` recompiles the decor material mid-ride without `warm`.
* Low builds far-tree stand-ins for a 20 m band that is mostly fog.
* Features, rails, gates, lifts and checkpoints are never culled.
* About 38 KB allocated a frame (mostly inside Three.js's renderer), and a 30 to 50 ms major GC after a map load.
* The light pools' fragment code runs by day too.
* Per frame: HUD and DOM writes that force layout, the corner map's redraws, other riders' rigs and their updates, audio node work, and anything per frame that isn't in `EXCLUDE`.
* Shader compiles at first sight of something (warm them where it's cheap).

Hard lines (never crossed to save time):

* Every sim output stays byte-identical; the fixed 120 Hz step and the physics don't change.
* No allocations in the per-frame loop; nothing loads or runs before the first input; WebGLRenderer only; no new dependencies; the obfuscator's runtime-costly options stay off.
* The game looks the same on every preset: screenshot diffs per map before and after. A cut that changes the look (tree density, view distance, particles, pixel ratio, Auto's ladder, fog) is only a proposal for Case, with the time it saves and screenshots.
* Multiplayer, leaderboards, the market and the tracker keep working, and the Worker's request counts don't grow.

Ask me with AskUserQuestion, at the start, recommending one option each time:

* Where it feels slow or stutters to me (which maps, menus, lobbies, and on which computer: the school Chromebook or this PC).

And after step 1's measurements:

* Which of the look-changing cuts to make, if any (each with its ms saved and screenshots).
* Deploying and pushing main once it's checked (recommend yes; the Worker only if this milestone changed it).

Size: if the session nears about 300K of context, stop at a clean commit, write a handoff into this section (what's measured, what's fixed, what's next), and split the rest into 43b (for example load time, menus and editors).

Check:

* `npm run build` with zero errors; every sim output byte-identical; tools/model outputs the same; the before and after table for every map at Low and Auto, with long frames counted; no map's screenshot changed (or only the changes Case approved); a lobby with the local Worker and `?boards=test` still works; the first load fetches nothing new before the first input (the network log); embed, console clean.
* **Owner playtest:** Case on the school Chromebook, Low then Auto: report the frame-rate readout on two maps and any spot that stutters.

Update GAME_DESIGN.md (milestone 43's entry, the measured table, Known issues) and ARCHITECTURE.md (what changed, what's fragile now), and commit on main. Mark its Status row in this file in the same commit. Then deploy and push as Case answered, in the order under "Round 4" above.

---

## Round 5: milestones 44 to 68 (planned 2026-12-22, built for Duet)

Case asked for better snow and light, better weather, things that move in the wind, better models, a UI overhaul and the cheats fix ("Go as far as you can with the visual improvements", "Make these duet compatible", "Split up the visual milestones into smaller ones if need be"). This replaces the 2026-12-08 decision that only bug fixes follow round 4. The answers are under "Decided on 2026-12-22" above. **Nothing here is built yet.**

### Order, and what can run side by side

**44 first** (it's live and puts clean scores on the wrong board). **Then 45 and 46** (the check tools; they can run side by side). After those are merged there are four lanes. Inside a lane, go in order; run **at most two lanes at once**, and merge one pull request at a time.

| Lane | Milestones, in order | Main files |
|---|---|---|
| A. Snow, sky, weather | 47 → 48 → 49 → 50 → 51 | terrainMesh.ts, backdrop.ts, weather.ts, scene.ts, snowFx.ts |
| B. Rider | 52 → 53 → 54 → 55 | skierRig.ts, skierView.ts |
| C. World models | 56 → 57 → 58 → 59 → 60 | models.ts, decor.ts, chairlifts.ts, expressLift.ts, town.ts |
| D. Menus and HUD | 61 → 62 → 63 → 64 → 65 → 66 → 67 | src/ui/, style.css |

68 is last, on the PC. Stopping after any milestone leaves a complete game, so the order of the lanes is Case's choice; A first changes the most on screen. Every lane adds to config.ts and GAME_DESIGN.md: keep additions in their own block, so merges stay simple. 51 adds a fifth weather tile and 62 redraws the map select: whichever comes second fits the other.

### How to hand one to Duet

`main` must be pushed first, or Duet can't see this plan. Then paste, with the milestone's number and branch:

`Build Milestone 44 of Park Laps from docs/polish-milestones.md: read "Round 5" down to "Milestone 44", the milestone's lane intro if it has one, and its own section. Load the game-design and working-efficiently skills. Work on branch m44-scores, open a PR to main, and follow game-design workflow.md section 3.`

The PC session that hands it over sets the Status row to "☁ Duet, branch m44-scores", so nobody builds it twice.

### Rules for every round 5 milestone

1. **The questions are already answered.** Don't stop to ask. If a new choice comes up, build the recommended option and list the others in the PR.
2. **The skin rule (Case's hard rule: don't change how current marketplace skins look).** Locked, exactly as they are today:
   - vertex positions and colors, at rest, of every part a skin paints: the jacket and pants (every pattern, painted slots, Camo, So Faded), the hood (it wears the jacket's squares), skis, boards, carved shapes and camber;
   - the flat drawings (Locker thumbnails, market cards, editors) and every saved format (`outfit.v1`, `customSkis.v1`, `customWear.v1`, `skiShapes.v2`, look codes, market data), and `src/online/marketRules.ts`;
   - the light on the rider: `CONFIG.light`, the Locker stage's lights, and each existing weather's `sun`, `sunIntensity`, `hemi*` numbers. The rider shares the scene's lights with the snow, so **never fix the snow by changing a light**: change the snow's own colors or its own shader numbers;
   - no tone mapping, color space or renderer output change.
   `tools/model/skinLock.ts` (45) checks this. Its saved answers are never regenerated to make a change pass. If it fails, the change is wrong.
3. **The sim doesn't change.** Every tools/sim output is byte-identical. All of this is looks: weather and wind never push the rider, and collision shapes stay as they are.
4. **The same look on every preset** (Case: school is getting MacBook Neos). Low gets every effect with smaller counts, not a different look. Chromebooks are still in use, so CLAUDE.md's floor stays: 60 fps on Low, never under 30. Every new effect has its own on/off and amount per preset in config.ts, so one can be cut without a rewrite.
5. **The round's budget,** against the numbers saved in 46: at most +1.0 ms of CPU a frame (median, CPU slowed 4×), +12 draw calls and +40,000 triangles on any map at Low, all milestones together. Each PR says what it added. No allocation per frame. Nothing runs before the first input. No new dependency, no textures, no post-processing, no realtime shadow maps.
6. **What the cloud can't check** (real GPU, frame rate, feel, sound, online play) is marked "built, not finished" in the PR, with exactly what the PC should look at. On 2026-12-11 the cloud browser couldn't run WebGL: try `--enable-unsafe-swiftshader` once, and if it still fails use the picture tools.
7. **The cloud session leaves this file alone.** It updates GAME_DESIGN.md (the milestone's own entry) and ARCHITECTURE.md (what moved, what's fragile now) in its branch. The PC review marks the Status row.
8. **"Done when" always includes:** `npm run build` clean, `skinLock.ts` passes, sim outputs identical, new numbers in config.ts, and before and after pictures in the PR that the session looked at itself.
9. **The PC review** (game-design workflow.md section 3d): merge main in, read the diff, run the checks (independent ones side by side), play it on a production build, screenshot the same spots before and after, then the embed page, storage blocked, console clean. Pushing, deploying the Worker and Basecamp notes follow CLAUDE.md, with Case's OK for the push and the deploy.

## Milestone 44: Scores that count: the false "cheats on", and high cheat scores

**☁ build, 🖥 check and deploy.** Model: Sonnet 5.6, medium (the causes are found). Branch `m44-scores`. Worker deploy: yes.

Case: "Cheats must not turn on by themselves in multiplayer", "The cheats mode, the thing that invalidates scores", "Pair it with the fact that it doesn't report really high cheat score runs".

**What's wrong, found 2026-12-22 (don't re-investigate, reproduce it once):**

* **It isn't other riders.** No lobby message carries a cheat, and a clean rider in a lobby with a cheater kept every cheat off. Nothing in the code switches a cheat on.
* **It's the Christmas snow.** `src/seasonal/christmas.ts applyChristmasWeather()` writes 0.12 into `CONFIG.weather.{bluebird,overcast,night}.fx.snowfall`. `src/sim/tuning.ts configChanged()` compares **all** of CONFIG with its values at load, so it returns true, `score.ts cheatsOn()` returns true, and every combo is tainted. Seen in the running dev build: every cheat off, `configChanged()` true, alone and in a lobby; with `?xmas=off` it's false.
* **Who it hits:** everyone, on every map, alone or online, since the Christmas update (4da0a03, 2026-12-11) until January 5, 2027. Combos go to the map's Cheats board and save as `<map>#cheats`. The "Cheats on" tag stays hidden, because `syncCheatsTag` only runs when a cheat or the panel changes. Slalom times follow the tag, so they stay clean unless something syncs it.
* **High scores vanish.** `src/online/limits.ts COMBO_MAX` is 10,000,000. `boards.ts post()` returns "not posted" for anything higher, with no message, and the Worker refuses it too. But `bests.ts submitCombo` has already saved it as the local best, so later runs below it are never "a best" and never post either. A cheated Slalom time under 20 s (`MS_MIN`) is dropped the same way.

Read first: `src/sim/tuning.ts`, `src/seasonal/christmas.ts`, `src/sim/score.ts` (grep `cheatsOn`, `taintCombo`), `src/core/bests.ts`, `src/online/limits.ts`, `src/online/boards.ts` (`post`), `src/online/index.ts` (`post:`, `postFor`), `src/ui/finishBoard.ts`, `src/main.ts` (grep `syncCheatsTag`, `submitCombo`, `postScore`, `startChristmas`), `src/online/mpRules.ts` (`BEST_MAX`), `worker/src/index.ts` (grep `valueInRange`), `worker/src/room.ts` (the `'s'` case), `tools/sim/score.ts`.

Items:

1. **Only gameplay numbers count as cheating.** `configChanged()` compares a named list of blocks: the ones the sim runs on (`BLOCKS`), plus `skis`, `boards`, `cheats`, `score`, `checkpoints` and every other block a file in `src/sim/` reads (grep `CONFIG\.` there; list each in the PR as in or out, with why). Looks, camera, sound, weather and quality never count. `resetConfig()` still restores everything.
2. **Christmas stops writing into CONFIG.** The flurries become a number the snow effects ask for (the higher of the weather's own snowfall and the season's). It looks the same, still ends by itself on January 5, and `?xmas=on|off` still works.
3. **The tag tells the truth.** "Cheats on" shows exactly when `cheatsOn()` is true, on arriving at a map too, so scores can never be marked in secret again.
4. **High cheat scores post.** Cheats boards take combos up to 1,000,000,000, and a higher one posts as exactly that. Cheated Slalom times post from 1 s. The clean boards keep today's limits. The check needs the board, not just its kind: change `valueInRange` in the shared file, so the game and the Worker can't disagree. Raise the lobby's `BEST_MAX` to match. A 10-digit score fits the HUD, the finish board, the leaderboard and the lobby list at 1366×657 and on a phone.
5. **A best that didn't post isn't lost.** Remember, per board, the last value the Worker accepted. When the online code next loads with a board name set, send any saved best above it once. This also rescues cheat bests already stuck over 10,000,000. A refusal says so in plain words on the finish board; never silently.
6. **Don't move old scores.** A combo saved on a Cheats board since December 11 can't be told apart from a real cheat, so leave them. The patch note says clean scores were going to the Cheats boards and to set them again.

Out of scope: new cheats, the tuning panel's contents, showing riders who cheats in a lobby.

Done when:

* A new `tools/sim/cheats.ts` prints one PASS or FAIL line a case and exits 1 on a fail: changing any number in a looks block leaves `configChanged()` false; changing one in each gameplay block makes it true; each cheat on makes `cheatsOn()` true, and off again false; the season's snow on leaves it false. Run it before the fix to see it fail.
* `grep -rnE "CONFIG(\.\w+)+ *=[^=]" src` finds writes only in the tuning panel and `resetConfig`, and no other file writes through an alias.
* Every tools/sim output is byte-identical; `npm run build` has zero errors.
* Worker tests, new cases in `worker/test/`: a cheats combo of 50,000,000 and one of 1,000,000,000 post; 1,000,000,001 and a clean 10,000,001 are refused; a cheats time of 5 s posts and a clean one is refused.

PC review: with the local Worker and `?boards=test`, a clean combo with Christmas on lands on the clean board, alone and in a two-rider lobby where the other rider has every cheat on (two browser contexts, both visible); a cheated combo over 10,000,000 shows on the Cheats board; turn the network off, set a best, turn it on, and it posts. Then deploy the Worker **first** and push main.

**Owner playtest:** ride one clean combo on parklaps.web.app and check it's on the clean board.

## Milestone 45: The skin lock, and one wind

**☁ cloud.** Model: Opus 5.6, medium. Branch `m45-skin-lock`. After 44. Worker deploy: no. Players see nothing.

Why: 20 look changes are only safe if a machine can prove the skins didn't move.

Read first: `tools/model/skiHash.ts`, `src/render/skierRig.ts` by range (`SkierRig`, `parts()`, `wear`, `JacketLower`), `src/render/wearPanels.ts`, `src/core/outfit.ts`, `src/ui/marketGlue.ts` (`marketThumb`), `src/render/lockerStage.ts` (its lights), `src/render/snowFx.ts` (`gust`), `src/render/cloth.ts`.

Items:

1. **`tools/model/skinLock.ts`.** One fingerprint a line, compared with a saved file, `tools/model/skinLock.txt`, made from today's main:
   - jacket, pants and hood meshes in the standing pose and in a crouch, for every pattern and for a painted slot whose every square is a different palette color (positions and colors, part by part, so a failure names the part);
   - every ski and board graphic, painted slots, the carve presets and camber (reuse `skiHash.ts`);
   - the flat drawings, through a fake canvas that records what's drawn;
   - saved text: save, load and share one of each and compare;
   - the locked light numbers (rule 2).
   `--update` rewrites the file and prints a warning that only Case may ask for it.
2. **`src/render/wind.ts`:** move the gust out of `snowFx.ts` into one shared module that gives the weather's wind and gust at a moment, and the wind felt by something moving (wind minus its velocity). The snow uses it and looks exactly the same. 49, 54 and 58 build on it, so their lanes don't wait for each other.

Done when: `skinLock.ts` passes, and fails, naming the part, for each of these tried and undone: one square's color changed, one jacket point moved 1 mm, bluebird's sun changed. A test shows the gust's values are the same before and after the move. Under a minute to run.

PC review: a smoke test and a look at blowing snow.

## Milestone 46: Pictures without a browser

**☁ cloud.** Model: Opus 5.6, medium. Branch `m46-look-tools`. After 44; can run beside 45. Worker deploy: no. Players see nothing.

Why: Duet has no graphics card, so without this it builds looks it can't see.

Read first: `tools/maps/overview.ts` (it already writes PNGs), `tools/model/budget.ts`, `src/render/terrainMesh.ts` (`createChunk`), `src/render/scene.ts`, `src/render/weather.ts`, `src/render/backdrop.ts` (`setColors`), `src/render/models.ts` (the exports).

Items:

1. **`tools/look/shot.ts`,** a small software renderer (triangles, depth, flat Lambert light with the game's sky light and sun, fog, vertex colors, PNG out): `terrain <map> <spot> <weather>`, `rider <outfit> <pose>` (four sides) and `model <name>` (four sides). It draws the game's own geometry and colors. A wrong name lists the right ones. If Lanternfall's repo is within reach, start from its `tools/asset-shot.ts` and `tools/weapon-preview.ts`, with the "From" line; else write it fresh. Shader-only effects (ripples, aurora) can't show: it prints that.
2. **`tools/look/snowStats.ts`:** for a map and spot, snow-only brightness (mean, spread, share of pure white) and how much of the spread comes from the ground's shape against the random shade; and the sky's share of pure white.
3. **`tools/look/parts.ts`:** for one model, triangles, size, parts touching nothing, faces in the same plane with different colors, and faces that point the wrong way.
4. **The baseline,** in ARCHITECTURE.md: `budget.ts`'s lines, triangles of every tree and prop, each map's instances and triangles near the start, snow stats at three spots a map, and the time to build a terrain chunk in Node.

Done when: `shot.ts` makes a picture of Park's start, the default rider and a pine that a person can recognize (attach them). `snowStats.ts` on Park roughly matches the browser on 2026-12-22: snow between about 226 and 247 of 255, spread about 9, sky pure white near the sun. Each tool finishes in under a minute.

PC review: one `shot.ts` picture beside the same view in the game.

---

## Lane A: snow, sky and weather (47 to 51)

Case: "The snow reads as a flat white sheet: each triangle gets a random shade, so slopes and bumps don't show. Color it from the ground's shape instead. The sun glow also turns much of the sky white at the Park start." And for weather: northern lights, "Pair these with existing weather and make the existing stuff better", plus an optional Changing pick.

**Checked 2026-12-22:** right on both. In `terrainMesh.ts createChunk`, `color()` mixes white toward shade by `hash2`, a random number. The light can't make up for it: the sun is about 67° up, so gentle slopes get nearly the same light. Snow pixels run from about 226 to 247 of 255. It is **not** clipping, so dimming lights isn't the fix (and rule 2 forbids it). The sun's glow is 10 times the disc's radius (about 12° out) and adds on top of the haze's brightening, so its middle is pure white: 19% of the top fifth of the screen when looking near it.

**The rider's light in the four weathers stays locked** (rule 2). The snow's own shading, the sky, the air and the fog carry every improvement in this lane.

Lane read first: `src/render/terrainMesh.ts`, `src/render/backdrop.ts` by function, `src/render/weather.ts`, `src/render/scene.ts` (`applyWeather`, `setViewRange`), `src/config.ts` (`weather`, `sun`, `light`, `snowFx`), ARCHITECTURE.md's "Rendering: world and quality" with its Fragile list.

## Milestone 47: Snow shaded by the ground's shape

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m47-snow-shape`. After 45 and 46.

Also read: `src/render/features.ts` (`snowShade`, `gridMesh`), `src/render/backdrop.ts` (`litGroundGeometry`, `plainTint`), `src/render/avalancheView.ts` (its snow colors), `src/render/lightPools.ts` (`litByPools`).

Items:

1. **Color from shape.** Each snow face is shaded by:
   - **slope and facing,** against the snow's own sun direction (`CONFIG.snowLook`: the real light's side, but about 25° up, so gentle rolls show). Sunny faces warm cream, faces turned away cool blue;
   - **hollows and crests,** at two sizes (one cell, and about 12 m): dips, the foot of a jump and gullies go bluer; lips and ridges brighter;
   - **steepness:** steep snow a little darker and bluer before rock takes over;
   - **a trace of the random shade,** at most 15% of today's, so big flats aren't plastic.
2. **Shade follows the weather.** The shape shade is its own vertex number with a strength per weather, set by one shared shader value (strong in bluebird, soft in overcast, faint in a blizzard, blue and mild at night). Don't bake the sun's part into the color.
3. **Everything that is snow matches:** jumps, landings, pipes, quarters, avalanche beds, the far stand-in and the plain. No seam where a jump meets the slope, or at the far plane.

Fragile: near chunks, coarse near chunks and far chunks must shade from the same fine heights, or the ground changes color as it swaps detail; skirts take their edge's color; chunks are built while riding, so building one may take at most 1.5 times 46's number.

Done when: at Park start, Park mid-run, Freeride summit and Big Air in bluebird, the snow's brightness spread is at least double today's, its average is between 195 and 230, none of it is pure white, and at least 80% of the spread comes from shape. Pictures of four maps in four weathers.

PC review: ride Park, Freeride, Slalom and Big Air in all four weathers; look for patches that pop as you approach, banding, and seams at jumps. Frame time at Low, CPU 4×.

**Owner playtest:** Park and Freeride in bluebird: can you read bumps and landings before you reach them, and is it still white enough to feel like snow?

## Milestone 48: The sun, long shadows and sparkle

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m48-sun-shadows`. After 47.

Also read: `src/render/backdrop.ts` (`setColors`, `createSun`, `placeSky`), each map's `sky` block.

Items:

1. **The sun.** Only the disc itself is pure white. The glow is smaller and softer and never adds past white, and the warm haze fades out sooner. Bluebird sky stays blue at the Park start. Check every map's own sun placement.
2. **Baked shade from big ground:** ridges, cliffs and the sides of the halfpipe shade the snow beyond them (a short walk over the heightfield toward the snow's sun, when the chunk is built). Soft edges, fading by weather with 47's shader value. No shadow maps.
3. **Groomed runs:** faint corduroy lines near the camera, fading by about 30 m.
4. **Sparkle:** small glints within about 25 m in bluebird and at night.

3 and 4 live in the snow's shader, each with an off switch. If either costs over 0.3 ms at Low on the PC check, it goes to Medium and up.

Done when: the sky's share of pure white at every map's start is 2% or less, disc included; 47's snow numbers still hold; chunk building stays within 47's limit with the shade walk included.

PC review: corduroy and sparkle on a real GPU (shimmer while moving is the risk), shaders compile with no console error, frame time with each effect on and off.

**Owner playtest:** stand at the Park start and look at the sun, then ride one groomed run. Does anything flicker?

## Milestone 49: Better Bluebird, Overcast, Blizzard and Night

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m49-weathers`. After 48.

Also read: `src/render/snowFx.ts` (`setWeather`, `snowfall`, `flake`), `src/render/wind.ts`, `src/render/backdrop.ts` (`Backdrop.setWeather`, `setHaze`, `relightPeaks`, `createStars`), `src/audio/ambience.ts` (`setWeather`).

Items:

1. **Bluebird:** a few low-poly clouds drifting over the peaks, their soft shadows sliding across the snow (the snow only), and fine glittering ice in the air.
2. **Overcast:** a cloud ceiling in layers instead of one gray, thicker toward the peaks, with light flurries that come and go.
3. **Blizzard:** gusts you can see. The view breathes between about 90 and 140 m, snow streams low over the ground, flakes slant with the wind, and the howl rises with the same gust.
4. **Night:** stars that twinkle a little, a soft halo on the moon, and moonlit snow with real shape.

Done when: pictures of each weather on two maps; the blizzard's view range never leaves its limits in a 10-minute headless run; flake counts per preset are no higher than today's plus 25%.

PC review: each weather on Park and Freeride for a minute, with a real speaker; frame time in a blizzard at Low, CPU 4×; Christmas flurries still fall.

**Owner playtest:** one blizzard run: is it still fun to ride, or can you see too little?

## Milestone 50: Northern lights

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m50-northern-lights`. After 49.

Two or three slow green curtains with purple edges across the Night sky, brightening and fading over a minute or so and sometimes nearly gone. They tint the snow faintly through the snow's own shader value, **never the rider**. At most 3 draw calls, moved on the GPU, drawn behind the peaks, and never over the menu backdrop. Same on every preset, with fewer strips on Low.

Also read: `src/render/backdrop.ts` (`createStars`, `createMoon`, how the sky follows the camera), three.js's own docs for the shader hooks used.

Done when: the curtains' shape and colors at five moments are drawn by a small tool from the same formula the shader uses; the peak tint on the snow is under a limit in config.ts; draw calls counted.

PC review: the real thing on a real GPU from Freeride's summit and Park's start, in the embed too; no console error; fps with it on and off.

**Owner playtest:** Night on Freeride's summit. Magical, too much or too faint?

## Milestone 51: Changing weather

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m51-changing`. After 50.

Also read: `src/core/weather.ts`, `src/ui/weatherPicker.ts`, `src/main.ts` (grep `setWeather`, `applyWeatherLook`, `applyView`), `src/render/world.ts` (`setWeather`).

Items:

1. **A fifth pick, Changing,** on the map cards and in pause, saved like the others (`?weather=changing` works). A picked weather still stays put. It starts on a random weather, holds 2 to 4 minutes, then blends for about 40 s to a neighbor: Bluebird ↔ Overcast ↔ Blizzard, Overcast ↔ Night, Night → Bluebird.
2. Keep what's **picked** apart from what's **showing:** only main and the picker know "changing"; sound, snow and sky get one of the four, or a blend of two.
3. **No blizzard rolls in during a timed run;** it waits for the finish. Each player's weather is their own, as today: no lobby message, no Worker change.
4. **Blending without hitches.** Lights, fog, view range, snowfall and the snow's shading blend every frame with no allocation. The sky and peaks are recolored a slice at a time, never all in one frame. Lamps and windows come on partway.

An older game that reads "changing" from storage already falls back to bluebird (`isWeather`): keep it that way.

Done when: a headless test runs Changing for 60 simulated minutes and checks that every step is an allowed neighbor, holds and blends keep their lengths, no blizzard starts in a timed run, and each blend ends exactly on the weather's own numbers.

PC review: every step sped up, with a frame-time trace over a blend at Low, CPU 4×; sound fades with it; pausing and changing maps mid-blend.

**Owner playtest:** ride Freeride on Changing for ten minutes. Does the change feel natural?

---

## Lane B: the rider (52 to 55)

Case: "make the model better as long as it doesn't mess with marketplace stuff", and "Responsive models, for example clothing and other parts fluttering in the wind".

**What may change and what may not:**

| Rebuild | Keep exactly (rule 2, or Case already approved it) |
|---|---|
| Helmet, full-face helmet, cap, bucket hat, beanie, Santa hat, jack-o'-lantern (52) | Jacket and pants meshes, every pattern, cuffs and pockets |
| Goggles, face, neck gaiter (52) | The hood (it wears the jacket's squares; approved in 37) |
| Mittens and hands: a thumb, a real grip on the pole (53) | Skis, boards, carved shapes |
| Ski and snowboard boots (53) | Bindings (rebuilt and approved in 41) |
| Poles, grips, baskets, straps (53) | The backpack (four rounds with Case in 37) |

Shared outfits keep the same picks and colors: a red cap is still that cap, only better made. The outfit's ids, colors and saved text don't change. 52 and 53 together add at most 2,000 triangles to the default rider (7,662 with the pack today) and to the worst look (14,036 today), and no draw calls (17).

Lane read first: ARCHITECTURE.md's "Rendering: skier and camera" (all of its Fragile notes), `src/poses.ts` (`?set=looks`), game-design `models.md` sections 2, 3 and 8, and `src/render/skierRig.ts` **by range** (it's 3,175 lines).

## Milestone 52: A better head: hats, helmets, goggles, face

**☁ build, 🖥 check.** Model: Opus 5.6, high (Case judges it up close). Branch `m52-head`. After 45 and 46.

Also read: `buildHead` and each hat in `skierRig.ts`, `src/render/firstPerson.ts`.

Items:

1. **Look before building:** `shot.ts` sheets of every headwear from four sides, today. List what reads as plain or wrong.
2. **Rebuild each one** from real parts with detail bands: shell edges, vents, brim thickness and curve, seams, a goggle frame with a lens curve and strap clips, a face with some shape, a gaiter with folds. Case has rejected single shells and plain procedural hats before, so aim for the finished look.
3. Hats sit on the goggles through their edge functions, and the hood still goes over what it went over.

Done when: `clearance.ts` reports nothing new against main; `parts.ts` finds no floating part, same-plane color clash or wrong-way face; sheets of every headwear in three colors.

PC review: `poses.html?set=looks`, the Locker from every side, a crash, first person, another rider in a lobby.

**Owner playtest:** the Locker, zoomed in, each headwear once. Name anything that still looks cheap.

## Milestone 53: Better hands, boots and poles

**☁ build, 🖥 check.** Model: Opus 5.6, high. Branch `m53-hands-boots`. After 52.

Also read: `buildFoot`, `buildBoardFoot`, `buildShin`, `BODY` and the mitten and pole builders in `skierRig.ts`, `tools/model/{clearance,boardBody,boardReach}.ts`.

Items: mittens with a thumb, cuff and closed grip; ski boots with shell, tongue, cuff and buckles; snowboard boots with laces, tongue and sole; poles with a shaped grip, strap and basket. Gloves hold the poles and reach every grab, boots sit in the approved bindings, and first person shows no floating cuffs (28's lesson).

Done when: `clearance.ts`, `boardBody.ts` and `boardReach.ts` report nothing new against main; `parts.ts` clean; sheets of both boots and hands, with and without poles.

PC review: every grab on skis and board, a rail, a crash, first person, three market designs worn before and after side by side.

**Owner playtest:** one run on skis and one on a board, pausing on a grab. Do the hands look like they're holding on?

## Milestone 54: Jacket and pants move in the wind

**☁ build, 🖥 check.** Model: Opus 5.6, high (it moves painted parts). Branch `m54-cloth`. After 53.

**The line on skins:** colors and squares never change, and standing still in no wind the rider is exactly today's rider. In the Locker, the editors and the market nothing moves. Only riding fast, airtime and gusts ripple the cloth.

Also read: `src/render/cloth.ts` (the pattern to copy), `src/render/wind.ts`, `JacketLower.fit`, `segment`, `garmentPrism`, `splitPrism`, `setOutfit` and `repaintWear` in `skierRig.ts`, `src/render/skierView.ts`, ARCHITECTURE.md's notes on the thigh push and the two `onBeforeCompile` patches.

Items:

1. **Jacket hem:** streams back with speed and lifts in the air and on drops, up to about 6 cm, after the thigh push, so legs still never come through it.
2. **Sleeves and pants legs** ripple in the vertex shader (up to about 1.5 cm on sleeves, 3 cm on pants), with no movement at the shoulders, elbows, hips, knees and cuffs, so no seam opens.
3. **It follows what you do:** a tuck presses cloth flat, spins throw it outward, a landing makes it drop and bounce once.

Rules: at wind 0 the shader adds exactly nothing. Vertex position and color data stay as they are, and the ripple is added on the GPU, or in the hem's own fit. No new draw calls. At most two new shader programs, compiled at map load by `compileEverything`. Riders share materials, so one rider's wind can't leak into the next.

Done when: a headless test drives the wind from 0 to full in every pose and checks that hem and pants never come closer to the legs than today, joints don't open (0 mm at each seam) and movement stays under the limits; `clearance.ts` shows nothing new; `rig.apply` costs at most 10% more in the 20,000-frame profile.

PC review: bomb Freeride, a big air, a spin, a tuck, a crash and a stop, in chase and first person, plain and with a busy painted jacket; the Locker before and after is the same picture.

**Owner playtest:** ride Freeride fast in your favorite market jacket. Too much flapping, too little, or right?

## Milestone 55: Straps, hood and other riders in the wind

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m55-loose-bits`. After 54.

Also read: `src/multiplayer/riders.ts` (full and far riders), `buildPack` and the hood in `skierRig.ts`.

Items:

1. **Loose bits with spring:** the hood when it's down, pack straps, goggle strap ends, pole straps, the beanie's pom and the Santa hat's tip follow wind and hard landings, then settle. The hood moves as one piece, so its squares don't stretch.
2. **Other riders** move the same way, from the velocity their game already sends (no message changes, no Worker change). Far stand-ins don't.
3. Everything stops in the Locker, the editors and the market.

Done when: a headless test shows each bit settles within 1.5 s, stays inside its limit and never enters the head or back; `mpRules.ts` is unchanged; 8 full riders cost at most 10% more than on main in the profile.

PC review: a full lobby of bots (`worker/test/bots.mjs`) for frame time; each hat and the pack through a big landing.

**Owner playtest:** a lobby with a friend: do they look alive, or twitchy?

---

## Lane C: trees, lifts and buildings (56 to 60)

Case picked trees and nature, and lifts and buildings to overhaul, and trees that move. "Don't focus on the city, it sucks rn": **the City gets no work here, and its picture doesn't change** except where it uses the same trees.

Lane rules: collision doesn't change. `DECOR_SIZE`, `SCATTER_SOLID`, the lift's boxes and the building walls stay as they are, and what's drawn stays inside them, so what you see is what you hit. Every model passes `parts.ts` and has a four-side sheet in the PR.

Lane read first: `src/render/models.ts` and `src/render/decor.ts` by function, `src/maps/decor.ts` (`DECOR_SIZE`, `SCATTER_SOLID`), ARCHITECTURE.md's notes on scatter tiles and Low's view.

## Milestone 56: New trees

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m56-trees`. After 45 and 46.

Also read: `scatterModels`, `farScatterModels`, `pine`, `aspen`, `snag` and `setPineDress` in `models.ts`, `createDecor`, `scatterTiles` and `scatterMesh` in `decor.ts`, `src/render/culling.ts`, `src/seasonal/christmasTrees.ts`.

Items:

1. **At least four pines:** full spruce, narrow alpine fir, young tree, and a wind-bent one for ridges, with branch tiers that droop, broken outlines and snow lying on the branches. Picked from the tree's own seed, so a map's trees stay where they are.
2. **Aspens and dead trees** to the same quality.
3. **Far trees** match the new shapes' color and height, with no visible swap.

Rules: the Christmas lights still land on every kind of pine (`PineDress`) until January 5. A pine near the camera costs at most twice today's triangles, a far one no more than today, and a map draws at most 4 more calls.

Done when: sheets of each kind, bare and with the Christmas dress; map totals before and after, within budget.

PC review: Freeride's trees at speed in bluebird, blizzard and night; look for popping at the far swap; frame time at Low, CPU 4×, in the thickest trees.

**Owner playtest:** ride through Freeride's trees. Do they look like a real forest?

## Milestone 57: Rocks, logs and how things sit in the snow

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m57-rocks`. After 56; best after 47, to match its snow.

Items: rocks, boulders and crags with layers, cracks and snow caps that follow the top; fallen logs with bark and broken ends; the cornices to match. A soft blue contact shade and a small snow mound at each trunk and rock, merged or instanced, at most 2 more draw calls.

Also read: `rock`, `boulder`, `crag`, `deadfall` in `models.ts`, `cornice` in `decor.ts`, how `terrainMesh.ts` colors rock.

Done when: sheets of each; triangles near the start of every map within budget; mounds follow the ground on slopes up to 40° (a test samples under each edge: none floats more than 3 cm).

PC review: Freeride's cliffs and Park's edges close up, in bluebird and at night.

**Owner playtest:** Freeride's cliffs: do the rocks look like part of the mountain?

## Milestone 58: Trees that move, and snow that falls off them

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m58-tree-sway`. After 57.

Also read: `scatterMaterial` in `decor.ts`, `src/render/wind.ts`, `src/render/snowFx.ts` (`burst`).

Items:

1. **Sway:** trees bend a little in gusts (shader only, more toward the top, out of step with each other). Near and far trees and the Christmas lights bend together.
2. **Snow falls off** when a rider brushes past (about 1.5 m) or a strong gust hits near the camera: a puff and falling clumps from the crown through `snowFx.burst`, then that tree rests for about 20 s. No allocation, and no search over every tree (use the tiles).

Done when: a test shows the sway is 0 at the trunk's base and under its limit at the top, the lights' formula matches the tree's, and a run past 200 trees never starts more bursts than the cap.

PC review: brush past ten trees; stand in a blizzard among trees; frame time in the thickest trees; other riders set it off too.

**Owner playtest:** brush some trees on Freeride. Does it feel good, or get in the way of seeing?

## Milestone 59: Lifts

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m59-lifts`. After 46; can come before 57 and 58.

Also read: `src/render/chairlifts.ts`, `src/render/expressLift.ts`, `chairlift` and `station` in `decor.ts`, `src/config.ts` (`lift.housing`, `lift.booth`), `src/sim/obstacles.ts` (read only).

Items: chairs with a real frame, padding, back slats, a footrest and a grip on the cable; towers with a tapered tube, ladder, crossarm, sheave trains, a number and a pad at the foot; stations with a shaped roof, a bullwheel you can see, a glazed control booth, gates and signs.

Rules: housing and booth are matched to `config.lift` by hand: check them. The riders' lift keeps its loading spot, timing and safety bar. At most +8,000 triangles in view and +3 draw calls.

Done when: a small tool compares the drawn stations and towers with the sim's boxes and finds none more than 5 cm apart; sheets in the PR.

PC review: ride the Proving Ground lift up, bar down and up, in a lobby too; ski round every station by day and at night.

**Owner playtest:** one lift ride. Does it feel like a real chairlift?

## Milestone 60: The village: chalets, lodge, shops and huts

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m60-village`. After 59.

Also read: `src/render/town.ts` (`drawBuilding`, `roofTrim`, `drawTerrace`; not `drawHighrise`), `cabin`, `groomer`, `snowmobile`, `skiRack`, `mast` and `lampHead` in `models.ts`, `src/config.ts` (`obstacleBox`).

Items:

1. **Chalets, lodge and shops** on Freeride and Proving Ground: log and timber detail, balconies, window frames and shutters, stone footing, thick snow with icicles on the eaves, chimneys, warm windows at night, wood stacks, skis by the door.
2. **Around them:** cabins, the groomer, snowmobiles, ski racks, benches and lamp posts to the same quality.
3. **The City keeps today's version** through a detail switch: it shares this code (210 shops and 117 chalets).

Rules: walls and roofs stay exactly where collision has them, and rideable roofs keep their shape. At most +25,000 triangles in view in Freeride's village and +3 draw calls.

Done when: the drawn walls match the sim's boxes within 5 cm (59's tool); the City's totals are identical to main; sheets by day and with lit windows.

PC review: ski Freeride's village by day and night; frame time there at Low, CPU 4×; one look at the City.

**Owner playtest:** Freeride's village. Does it feel like a real resort? Say which resort you picture if not.

---

## Lane D: the UI overhaul (61 to 67)

Case: "do an overhaul of the models and ui". Asked for a direction: "Whatever you think is best", and which screens: "Do whatever you think". **Picked: Mountain first,** on every screen.

**The direction:** the mountain and your rider are the stars, and the menus get out of the way.

```
+--------------------------------------------------+
|  PARK LAPS                     4 riding now      |
|                                                  |
|  PLAY                                /\          |
|  Lobbies                         /\ /  \         |
|  Locker                O        /  \    \        |
|  Market               /|\      /    \    \       |
|  Leaderboards         / \     /      \    \      |
|  Settings          === YOUR RIDER, in 3D ===     |
|  Cheats                                          |
|  Board name [ Shredder    ]                      |
+--------------------------------------------------+
```

* Dark navy glass panels over full-size scenery, one accent (the game's orange) for "you are here" and Play, white for text, and trail colors (green, blue, black) only where they mean difficulty.
* Large, quiet type with clear sizes. The logo stays. Fonts are the ones already in the game: no downloads.
* Short, quick motion (under 200 ms), none with "reduce motion" on.
* Glass is a plain see-through color, not a live blur, which is slow on weak GPUs.

**Lane rules:** every key, controller, mouse and touch path works exactly as today; focus is always visible; text has at least 4.5:1 contrast. The HUD updates only what changed, with no layout reads per frame. New per-frame modules go in `tools/vite/obfuscate.js`'s `EXCLUDE`. The first load grows by at most 3 kB gzipped in total. Christmas decorations still fit until January 5. Designs are drawn, painted, saved and shared exactly as today: only the frame round them changes.

**"Done when" for every milestone in this lane:** 61's gallery pictures of the covered screens, before and after, at 1366×768, 1366×657, 1280×720 and 844×390, looked at, with nothing cut off or overlapping (the script checks); a keyboard-only and a controller walk through each covered screen passes in the gallery.

**PC review for every one:** the real thing with keyboard, mouse and a controller, the embed, storage blocked.

Lane read first: ARCHITECTURE.md's "UI and core", the `frontend-design` skill if it's there, and from 62 on `src/ui/theme.css` and the gallery.

## Milestone 61: The new look, in one place

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m61-ui-look`. After 44 and 45.

Read first: `src/style.css` by range (3,786 lines), `src/ui/menus.ts`, `src/ui/titleArt.ts`, `src/ui/padNav.ts`, `src/ui/phone.css`, `src/seasonal/christmas.css`, `poses.html` (the pattern for a dev page).

Items, each its own commit:

1. **A menu gallery, so the cloud can see its work:** a dev-only page (`menus.html`, not in the build) that shows every screen with made-up data and no WebGL, plus a script that takes a picture of each at the four sizes, finds text and buttons outside their boxes, and walks each screen by keyboard and controller. Take the "before" set.
2. **Split `style.css` by screen,** changing nothing on screen (the gallery pictures are identical).
3. **`src/ui/theme.css`:** colors, sizes, spacing, corners and motion as CSS variables; buttons, panels, tabs, tiles, sliders, switches and key hints as shared pieces.
4. **Pause wears it first,** as the sample Case judges: the mountain stays visible at the side, riding actions first, the rest in the compact grid as today.

**Owner playtest:** pause the game. Is this the look you want on everything? **Say so before 62 starts.**

## Milestone 62: Title and map select

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m62-title`. After 61, with Case's word on the look.

Read first: `src/ui/mainMenus.ts`, `src/ui/titleArt.ts`, `src/ui/mapSelect.ts`, `src/ui/weatherPicker.ts`, `src/render/lockerStage.ts` (`renderStage`, `present`), `src/boot.ts`.

Items:

1. **Title:** your own rider in 3D, wearing your outfit, standing on the mountain and turning slowly, drawn with the Locker's stage. All seven buttons keep the full width in one column (Case has asked for that twice) and now **fit 1366×657 without scrolling**. The tracker line, board name and dev box stay. Nothing loads or draws before the first input, and the rider pauses while the tab is hidden.
2. **Map select:** big cards with a real picture of each map (the trail map's art), difficulty, length, lobbies open now and your best; weather in one clear row, with room for a fifth tile.

PC review adds: the title's frame cost at CPU 4×, and the time from first click to a usable title against main.

**Owner playtest:** start the game and pick a map. Anything harder to find than before?

## Milestone 63: The HUD

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m63-hud`. After 62; best after 47, to be read against the new snow.

Read first: `src/ui/scoreHud.ts`, `src/ui/runHud.ts`, `src/ui/raceHud.ts`, `src/ui/toast.ts`, `src/ui/cornerMap.ts`, `src/multiplayer/hud.ts`.

Items: the combo is the star, with a big score, multiplier and time bar, readable on white snow; trick names pop and settle; toasts, corner map, speed, window buttons, lobby list and "Cheats on" share the look. Nothing sits in the middle of the view. A 10-digit cheat score fits (44).

Done when, also: HUD script time per frame no higher than main in the gallery's profile, during a long combo.

PC review adds: HUD frame cost on a production build at CPU 4×, over snow in all four weathers.

**Owner playtest:** one long combo on Park. Could you read it without looking away from the rider?

## Milestone 64: The Locker

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m64-locker`. After 62.

Read first: `src/ui/lockerMenu.ts` (1,093 lines, by function), `src/render/lockerStage.ts` (its lights are locked).

Items: the rider takes about half the screen, clear and close. Parts are grouped (Head, Jacket, Pants, Boots and bindings, Pack and poles, Skis or board), one group open at a time, instead of one long scroll of color rows. Picking a part turns and zooms the rider to it. Undo the last pick.

Done when, also: every part, color and pattern reachable today is still reachable (a script lists both).

**Owner playtest:** build a whole outfit. Faster than before?

## Milestone 65: The editors and the Market

**☁ build, 🖥 check.** Model: Opus 5.6, medium. Branch `m65-editors-market`. After 64. If it runs past one session, stop after the editors, open the PR, and the Market becomes its own.

Read first: `src/ui/skiEditor.ts`, `src/ui/shapeTab.ts`, `src/ui/wearEditor.ts` (their layout code only), `src/ui/paintGrid.ts` and `src/ui/wearGrid.ts` (read only), `src/ui/marketPanel.ts`, `src/ui/marketSigns.ts`, `src/ui/marketGlue.ts` (read only), `src/ui/market.css`.

Items:

1. **Editors:** the same tools and keys, better laid out: the canvas biggest, tools down one side with icons and names, colors together, the live 3D rider beside it. Drawing stays as fast as today.
2. **Market:** larger cards with the design as the star, clear filters and sort, uses and author readable, and Try on before Use, which changes nothing saved until you pick Use.
3. **Empty, loading and offline states** in plain words with a way forward.

Done when, also: every editor key does what the hints say (script); a painted, carved design saved before the change opens the same.

PC review adds: paint, carve, share and use a design with the local Worker and `?boards=test`; a drag in each editor on a production build at CPU 4× misses no frames; two real market designs look the same before and after.

**Owner playtest:** make a jacket from scratch and find one in the Market. What slowed you down?

## Milestone 66: Lobbies, leaderboards and the finish board

**☁ build, 🖥 check.** Model: Sonnet 5.6, medium (it follows the pattern). Branch `m66-ui-online`. After 62.

Read first: `src/multiplayer/screens.ts`, `src/multiplayer/multiplayer.css`, `src/ui/leaderboardScreen.ts`, `src/ui/finishBoard.ts`, `src/ui/boardRows.ts`, `src/ui/leaderboards.css`.

Items: the lobby list and room, chat, the leaderboards with clean and Cheats boards easy to tell apart, and the finish board. Chat keeps its safety rules and filters, and online parts stay in their lazy chunks.

PC review adds: a two-rider lobby end to end with the local Worker.

**Owner playtest:** join a friend's lobby and open the leaderboards.

## Milestone 67: Settings, controls, everything left, and phones

**☁ build, 🖥 check.** Model: Sonnet 5.6, medium. Branch `m67-ui-rest`. After 63, 65 and 66.

Read first: `src/ui/settingsMenu.ts`, `controlsMenu.ts`, `keyTester.ts`, `padTester.ts`, `cheatsMenu.ts`, `lookPrompt.ts`, `trailMap.ts`, `src/ui/phone.css`.

Items: Settings (grouped: Picture, Sound, Controls, Riding, Saved data), Controls, both testers, Cheats (with one line saying cheated scores go to the Cheats boards), the trail map, every sign and prompt, and phones held sideways. Then delete styles nothing uses any more, proved by the gallery. Dev-only parts stay dev-only, and the saved settings' format doesn't change.

Done when, also: the gallery shows no screen in the old look, and the CSS is no bigger in total than before 61.

PC review adds: rebinding a key and a pad button.

**Owner playtest:** five minutes on a phone held sideways and five on a laptop. List anything cramped.

---

## Milestone 68: Measure it all on real computers

**🖥 PC only.** Model: Opus 5.6, medium. After everything Case wants from the lanes is merged. Worker deploy: only if 44's hasn't gone out.

It also finishes what's open from 43: its code changes are merged (PRs 16 and 20), but its measuring table was never filled.

Items:

1. **The table** from milestone 43's step 1, on a production build at Low and Auto, 1366×657, CPU 4×: every map in bluebird, Freeride and Park in every weather and through one Changing blend, a full lobby. Compare with 46's baseline and rule 5's budget.
2. **Over budget?** Turn down the costliest effect per preset in config.ts first, keeping the look, and show Case pictures of any cut they'd notice.
3. **MacBook Neo:** nothing in the notes shows the game was ever tested in Safari. Test it on a Mac if one is at hand: WebGL shaders, sound starting on the first press, fullscreen, controllers, saved data, the sharp screen's pixel ratio on Auto, and Mac key names in the hints. Without a Mac, write the exact list for Case to run at school.
4. **The skin rule, once more:** `skinLock.ts`, and ten real market designs, before the round against after.
5. Clear what this covers in `docs/PC-TODO.md` section 4.

**Owner playtest:** on a school Chromebook **and** a MacBook Neo, with `?perf`: Park, Freeride's village and a busy lobby. Send the average, the 95th percentile and anything that stuttered.

Done when: the table is in this section, every map holds 60 fps on Low with the CPU slowed 4×, the Chromebook never drops under 30 (Case's numbers), and the skin lock passes.
