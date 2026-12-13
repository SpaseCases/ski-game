# CLAUDE.md

Browser-based 3D freeski game for Chromebooks. Read `GAME_DESIGN.md` before starting any feature. It is the source of truth for what to build.

**PC session: open `docs/PC-TODO.md` first.** It lists the jobs cloud sessions can't do (the Worker deploy, Basecamp notes, play-tests, old branches). Remove this line when that file is done and deleted.

## Stack (don't add dependencies without asking)
- Three.js (pin the exact version), `WebGLRenderer` only (no WebGPU)
- TypeScript (strict), Vite
- No accounts. Static build output in `/dist`
- One optional online service: the leaderboards and the looks saved under a board name (milestone 13), stored in Firestore (project `parklaps-3b60f`) and reached **only through the leaderboard Worker** (`worker/`, a Cloudflare Worker, the user's choice): the game `fetch`es the Worker's small JSON API (`src/online/api.ts`, address in `VITE_API_URL`), and the Worker calls Firestore's REST API as a service account (no Firebase SDK anywhere). The client code is its own lazy chunk (`src/online/`) that the first load never fetches. Blocked or offline, the game works the same and the board says "Leaderboard offline". Multiplayer (milestone 27) rides on the same Worker: lobbies are Durable Objects in it (WebSockets with hibernation, free plan), the client is its own lazy chunk (`src/multiplayer/`) that loads with the map select while "Ride with others" is on (the default since milestone 38: picking a map quick-joins a lobby) and that riding with it off never fetches, and blocked, offline or out of the day's quota it says so in plain words while riding alone goes on. The Worker also runs the title's tracker (milestone 38: riding now, visitors today, all-time visits; a `Stats` Durable Object, a check-in every 2 minutes from a tiny lazy chunk after the first input)
- Production builds are obfuscated (`tools/vite/obfuscate.js`, javascript-obfuscator, the user's choice): the menu, online and core modules get encoded strings and hex names, and the page's title and loading text are base64 in the HTML. The per-frame code (sim, render, maps, audio, config, and the modules in `obfuscate.js`'s `EXCLUDE`: `core/input.ts`, `core/loop.ts`, `core/skis.ts`, `core/gamepad.ts`, `ui/cornerMap.ts`, `ui/skiThumb.ts`, `ui/paintGrid.ts`, `ui/padNav.ts`, `ui/padTesterDraw.ts`) is only minified, so measure per-frame UI on a production build; keep runtime-costly options (control-flow flattening, dead code, self-defending) off
- lil-gui panel for live-tuning physics values, lazy-loaded in its own chunk: in production it loads only when opened from the Cheats screen (milestone 6b), so it never adds to the first load
- No physics engine in v1. Rapier comes in only if ragdoll crashes are added later

## Hard constraints
- **Target hardware:** low-end Chromebooks: ~4GB RAM, Celeron/MediaTek-class CPU, integrated GPU, 1366×768 screen. Must hold 60fps on the Low preset there and never drop below 30.
- **Keyboard or controller for playing** (controllers since milestone 26: the Gamepad API's standard mapping, read into the same actions as the keys, sticks digital past a dead zone). No pointer lock, no right-click, and no mouse-look while just moving the mouse. The mouse clicks menus, and the one exception (the user's request): click-and-drag on the game view orbits the camera around the skier, which eases back behind once riding. A second, dev-only exception (milestone 35, the user's request): with the dev unlock, the rifle's scope follows the mouse while aimed (still no pointer lock); nobody else's game listens to the mouse that way.
- **Runs inside an iframe:** a Google Sites page embeds the GitHub Pages URL. Detect `window.self !== window.top`; when embedded, show an "Open in new tab" button. Only show a Fullscreen button when `document.fullscreenEnabled` is true.
- **No sound before the first user input** (browser autoplay rules). Sound starts only on a real key press, click or touch: a controller press fires no event the audio could start on (and starting it without a gesture would warn in the console), so a pad-only player gets a one-time note to click or press a key.
- **localStorage can throw or get wiped.** Wrap every read and write in try/catch; the game must work without it.
- **Original work only.** The game is inspired by Shredsauce but has its own name, art, sounds, and code. Never copy Shredsauce assets, level files, logos, or text.

## Performance rules
- Low-poly, flat-shaded (`flatShading: true`, vertex colors instead of textures)
- Instanced meshes for trees and flags; merge static map geometry
- Fog caps draw distance; tie the camera far plane to the fog distance
- Lighting: one directional light plus one hemisphere light. No shadow maps on Low; use a blob-shadow decal under the skier instead
- Quality presets Low / Medium / High plus Auto, which lowers the pixel ratio when frame time stays over budget. Low = pixelRatio 1, antialias off
- No allocations in the per-frame loop (reuse vectors and quaternions)
- Nothing loads or runs before the player's first input: `src/boot.ts` shows a start screen and imports the game on the first click, key or controller button (`gamepadconnected`, an event: no polling). Don't add a static import, preload or timer that starts game work before then
- With no map loaded the menus' painted backdrop covers the canvas, so the frame loop doesn't draw the 3D scene then

## Architecture
- Fixed-timestep simulation (120 Hz with an accumulator), separate from rendering; the renderer interpolates
- Simulation code never touches Three.js scene objects. The render layer reads sim state
- Every tunable number (gravity, drag, friction, pop strength, spin and flip rates, landing tolerance, rail snap distance, camera offsets) lives in `src/config.ts`
- Maps are data: a heightfield plus a JSON list of features (jumps, rails, boxes, flags, trees, spawn, finish zone). No map is hard-coded into game logic

```
src/
  main.ts
  config.ts
  core/      game loop, input (rebindable keys), settings, storage
  sim/       skier physics, terrain sampling, rails, landing and bail checks
  render/    scene, skier model and poses, camera, quality auto-scaling
  maps/      map loader, terrain generation, maps/*.json
  ui/        HTML/CSS menus and HUD overlays
  audio/     Web Audio sound effects
  online/    the online leaderboards: the Worker API client and boards (a lazy chunk); limits.ts is shared with the Worker
worker/      the leaderboard Worker (Cloudflare): its own package.json, deployed by hand (worker/README.md)
```

## Tools
- **Three.js skills** in `.claude/skills/` are API reference, written against r160. They don't override this file: no OrbitControls or pointer lock, no post-processing, no PBR materials or textures on the Low preset. If a skill's example disagrees with the installed Three.js version, the current docs win.
- **Context7 MCP:** look up current Three.js and Vite docs before using an API you're unsure of, especially anything that changed after r160.
- **Playwright MCP:** play-test every milestone (see Workflow).
- **Chrome DevTools MCP:** record a performance trace whenever frame time is over budget, and in milestone 8. Fix what the trace shows rather than guessing.
- **frontend-design plugin:** use it for the menus, Locker and HUD in milestones 6a to 6d.

## Workflow
- Build in the milestone order in `GAME_DESIGN.md`. Finish and verify each milestone before starting the next.
- Before a milestone, read `ARCHITECTURE.md` (where everything lives and what breaks easily) and the milestone's "Read first" files instead of exploring the whole codebase.
- When a milestone adds, moves or splits files, or finds a new fragile spot, update `ARCHITECTURE.md` in the same commit.
- Greybox first: boxes and simple shapes until the feel is right. Polish comes after.
- After each milestone, run `npm run build` with zero errors. Then use the Playwright MCP to open the game, drive it with key presses, take screenshots, and check the console. A milestone isn't done until that passes.
- Also test through `embed-test.html` (a page that loads the game in an iframe) to catch embed problems.
- Commit at every working milestone with a clear message.
- When a mechanic feels wrong, adjust numbers in `config.ts` before rewriting logic.

## Deploy
- A GitHub Actions workflow builds on every push to `main` and deploys `/dist` to GitHub Pages and to Firebase Hosting (https://parklaps.web.app, project `parklaps-3b60f`, site `parklaps`; `firebase.json`), plus five mirror sites with the same build, added 2026-11-09 at the user's request: parklaps-ski, playparklaps, parklapsgame, parklaps-snow and parklaps-shred (each at `<site>.web.app`). A new site goes in `firebase.json`'s hosting list and in the Worker's `ALLOWED_ORIGINS` (`worker/wrangler.jsonc`, then redeploy the Worker), or its leaderboards are refused. GitHub is blocked on the school network, so Firebase is the address players use
- The leaderboard Worker is deployed by hand from `worker/` (`npm run deploy`), never by the workflow; its one secret, the service account's JSON key, is set with `wrangler secret put` and never enters the repo or a chat. It changes the live game, so ask first
- `firestore.rules` shuts out every request but the Worker's (service-account requests skip the rules). It's deployed by hand, never by the workflow, and only once the Worker is live: `firebase deploy --only firestore:rules`. It changes the live project, so ask first. Play-tests use `?boards=test` (the `testBoards` and `testLooks` collections), never the real ones; locally, `npm run dev` in `worker/` serves an in-memory store
- Vite's `base` is `./` (relative paths), so one build works at Pages' `/ski-game/` and at Firebase's root

## Basecamp patch notes
Whenever you finish a Park Laps update that players will notice, post its patch notes to the user's game site, Basecamp, without asking (the user's standing request, 2026-12-07). Do it once the update is pushed to `main`, so the notes never describe something players can't get yet.
1. Basecamp is the repo `SpaseCases/site-games`, cloned at `C:\Users\Casec\Documents\site-games` (clone it there if it's missing). In that folder run `git checkout main`, then `git pull`.
2. Open `launcher/patch-notes.mjs` and find the `'park-laps'` list inside `EXTERNAL_NOTES`. It's newest first.
3. Add one entry at the top of that list, shaped like the others:
   `{ date: 'YYYY-MM-DD', title: 'Short title', bullets: [ 'One plain sentence per change, in players\' words.', ] },`
   Use today's date. The title is a few words with no "Park Laps:" in front. Use 1 to 5 bullets. Leave out developer-only tools, refactors and behind-the-scenes work. The file uses single quotes, so write apostrophes as `\'`. If there's already an entry for today, add bullets to it instead of making a second one.
4. In the site-games folder run `node launcher/build.mjs`. It must finish with no error. If it fails, fix your entry.
5. Commit only `launcher/patch-notes.mjs`, with a message like "Basecamp: Park Laps patch notes, <title>", then run `git push origin main`. If the push is rejected, run `git pull --rebase` and push again. Never force-push.
6. Tell the user the title you posted. Basecamp deploys on its own a few minutes after the push.
