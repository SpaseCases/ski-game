# PC to-do: what only Case's PC can do

Written 2026-12-13 by a cloud session, at Case's ask ("whatever the computer needs put somewhere that it can read and do"). Everything below was checked against the repo and GitHub on 2026-12-13, after PR 20 merged (`4af73e3`). Cloud sessions can't deploy the Worker, reach Basecamp, play-test WebGL or delete branches, so these wait for the PC.

Work top to bottom. Tick a box (`- [x]`) when done, commit this file, and delete it once every box is ticked (and take out its line in `CLAUDE.md`).

## 1. Deploy the Worker (ask Case first)

It changes the live game, so confirm with Case before running it (CLAUDE.md, Deploy).

- [x] **Check what's waiting.** Ask Case when he last ran the Worker deploy, then list Worker changes since then:
  ```
  git log --oneline --since=<that date> -- worker/ src/online/limits.ts src/online/marketRules.ts src/online/mpRules.ts src/core/playerName.ts
  ```
  Known Worker-side changes that may not be live yet (from the cloud's notes; verify with that log): the developer's reserved name (PR 18, `4685a6e`), the online connection's leaner relay and "stop sending while hidden" (PR 19, `59bf985`), and, if no deploy has happened since Nov 29, the marketplace (M31), lobbies (M33), editors (M32) and cosmetics (PR 12).
- [x] **Run the Worker's checks locally first:**
  ```
  cd worker
  npm ci
  npm run typecheck
  npm run dev                                      # terminal 1; worker/.dev.vars holds a throwaway DEV_CODE, never the real one
  npm test                                         # terminal 2: mp, stats and shape checks (about a minute)
  DEV_CODE=<the .dev.vars code> node test/devname.test.mjs
  ```
  Every check passes, or stop and tell Case.

  Done 2026-12-13: last deploy was 63ea1cec (Dec 8), so only PRs 18 and 19 were waiting; typecheck, `npm test` and devname all passed; deployed as version `77534d05`; live boards load, a second tab joined the same lobby (2 riders), `?perf` showed a 56 ms ping.
- [x] **Deploy, on Case's yes:**
  ```
  cd worker && npm run deploy
  ```
  No new secret is needed (`GCP_SERVICE_ACCOUNT` and `DEV_CODE` are already set). Never paste a secret into a chat, commit or file.
- [x] **Verify:** open `https://parklaps.web.app/` and the boards load (no "Leaderboard offline"); join a lobby and see another rider (a second tab works); the `?perf` view shows a ping.

## 2. Reserve the developer's name (right after the deploy)

- [ ] On Case's computer, open the live game with Case's developer name and code saved (title screen code box). The game's code check reserves the name the first time it runs after a deploy (ARCHITECTURE.md, "The developer's reserved name").
- [ ] **Verify:** in a private window, type the developer's name with no code and finish a run: the board says "That name is reserved". Joining a lobby with it is refused the same way.

## 3. Basecamp patch notes

CLAUDE.md's "Basecamp patch notes" section is the standing rule (post without asking). Follow its steps in `C:\Users\Casec\Documents\site-games`. Everything below is live on `main` now, so it can all be posted. Check `launcher/patch-notes.mjs` first: anything already posted for these is skipped.

- [x] One entry per day, newest first, in players' words. Suggested content:
  - **2026-12-11:** the Locker's bindings no longer show a crossed-out black chip; a one-time tip names the first-person camera key; avalanche cracks no longer leave black gaps in the snow; smoother frame rate, and Low is much lighter on slow computers (softer picture, shorter view); other riders move more smoothly online and lobbies reconnect better; the Christmas update (snowy title, decorated trees, holiday touches until January 5).
  - **2026-12-13:** every pine decorated for Christmas; the holiday set (sweater jacket, candy-cane skis, beanie) is free to unlock December 16 to 25 and kept forever (players get it by playing in those days); fewer brief freezes when riders join or an avalanche starts.
  - Posted 2026-12-13 as "Christmas on the mountain" (12-11) and "Every pine decorated" (12-13); they went out inside a Saltline session's commit `4665e7a`, which picked up the same file.
  - Leave out the developer's reserved name, the `?perf` readout and other behind-the-scenes work.
- [x] `node launcher/build.mjs` finishes with no error; commit only `launcher/patch-notes.mjs`; `git push origin main`.

## 4. Play-tests nobody has done

All of these were built in the cloud and never played. Use the production site or `npm run build && npm run preview`. Note results here or in `docs/optimization-handoff.md`.

- [ ] **Low on a Chromebook with `?perf`:** Park, then City or Freeride town, then a busy lobby. Note the average, 95th percentile and long frames. Steps and tuning knobs are in `docs/optimization-handoff.md` (rounds 2 and 3); the 0.75 render scale needs Case's OK on the look.
- [ ] **PR 20 hitches:** (2026-12-13: no shader or WebGL errors in the console loading Park on the production build; the timings still need a visible screen) long frames when riders join or come into range; no hitch on the first avalanche, first night lamp, first spray; no shader errors in the console; map load only a little slower.
- [x] **Avalanche cracks:** start slides on Freeride and Proving Ground; no black gaps along the crack or after the slide.
  Checked 2026-12-13 with `node tools/sim/crackDrape.ts src/maps/freeride.json`: 15,231 m of crown, 0 problems near the camera. Proving Ground has no avalanche zones, so there is nothing to slide there. Not watched on screen.
- [ ] **Christmas:** decorated pines on every map, Low included, at a steady frame rate; the title's tree; `?xmas=off` turns it all off (`docs/seasonal.md`).
  Partly checked 2026-12-13: on Park the decorations add 1 draw and about 4k triangles (62 draws / 49k on, 61 / 45k with `?xmas=off`), and `?xmas=off` takes the holiday line off the title. Frame rate and Low still need a look on a real screen.
- [x] **Holiday set:** `?xmas-gift=on` unlocks it now; check the sweater, skis and beanie in the Locker and on the slope, and that it stays after a reload.
  Checked 2026-12-13 on `npm run preview`: `?xmas-gift=on` gives it (title line, `gifts.v1` saved), the sweater and candy-cane skis and boards show in the Locker and stay after a plain reload; with no gift and `?xmas-gift=off` they are hidden. Not looked at on the slope.
- [ ] **Online smoothness:** two or three tabs in one lobby, one throttled in DevTools (Slow 4G); riders glide, no wobble; a hidden tab comes back and rejoins.
- [ ] **Bindings chip and first-person tip:** the Locker's Bindings strip; the tip shows once.
  Partly checked 2026-12-13: the Bindings strip has 20 colors and no black chip. The tip's once-only behavior is not checked.

## 5. Old branches on GitHub (Case decides)

Cloud sessions get 403 on branch deletes. Delete from the PC (`git push origin --delete <branch>`) or on GitHub's Branches page.

- [x] **Fully merged, safe to delete** (no commits missing from main): `claude/dev-powers-polish`, `claude/m30-avalanches`, `claude/m31-marketplace`, `claude/m32-editors-pc`, `claude/m33-lobbies`, `claude/mp-polish`, `claude/project-thread-9z8t5a`, `claude/project-thread-dtzoea`, `claude/project-thread-l75oj2`, `claude/project-thread-nvyzku`, `claude/project-thread-pce6sv`, `claude/project-thread-pfdzxl`, `claude/project-thread-yownw4`.
- [x] **Same change already on main (squash-merged), safe to delete:** `claude/project-thread-3vklvl` (first-person tip), `claude/remove-black-binding`.
- [ ] **Has work that is NOT on main. Ask Case before deleting or merging any of these:**
  - `claude/phone-screens` (2 commits, 21 files: fit the screen, sideways sign, install and play offline; looks like milestone 36 work)
  - `claude/worker-deploy-workflow` (a manual "Deploy Worker" GitHub workflow, so the Worker could be deployed from a phone; it would need a Cloudflare token as a repo secret)
  - `claude/pause-lobby-fix` (the pause menu's Lobby plank only in a lobby; 1 line)
  - `claude/cosmetics-polish` (hex colors in the editors, ski bottoms; may be superseded by M32)
  - `claude/m32-editors` (replaced by PR 11; likely safe to delete)
  - Deleted 2026-12-13, with Case's yes: the 15 above, `claude/pc-todo`, and the three October branches (`clever-wozniak`, `gallant-euler`, `sweet-tesla`), which turned out to be fully merged into main. The five above are still on GitHub.

## 6. Tuning

- [ ] `docs/optimization-handoff.md` holds every optimization round's play-test steps, tuning knobs (`config.ts`) and leads (main.ts obfuscation, thigh-push allocations, terrain chunk pooling). Work through it after the play-tests above.
