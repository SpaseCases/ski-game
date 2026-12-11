import './multiplayer.css';
import { Vector3, type Camera, type Scene } from 'three';
import { CONFIG } from '../config.ts';
import type { Heightfield } from '../maps/types.ts';
import { BEST_MAX, chatAllowed, FIELD_COUNT, MP_MAPS, ROOM_MAX, SCALE, tidyChat, TRICK_MAX, trickOk, type LobbyEntry } from '../online/mpRules.ts';
import type { SkierPose } from '../render/skierView.ts';
import type { Screen } from '../ui/menus.ts';
import type { MapRider } from '../ui/trailMap.ts';
import { Link, lobbyApi, LobbyError, lobbyErrorText } from './connection.ts';
import { MpHud } from './hud.ts';
import { freeLook, lookText, paintedLook, paints, setPaintKit, stockLook, type PaintKit } from './looks.ts';
import { farColor, hitAt, Remote, RiderScene, shootRiders, type Detail } from './riders.ts';
import { LobbyListScreen, RoomScreen, type RoomRider } from './screens.ts';
import { Snowballs } from './snowballs.ts';
import { playBall, prepareBallSounds } from './snowSound.ts';
import type { AudioEngine } from '../audio/engine.ts';
import { createSample, decodeState, encodeState, sampleFromPose } from './wire.ts';

// Multiplayer (milestone 27): its own lazy chunk, which main imports only
// when "Ride with others" is on (milestone 38: on by default) and the map
// select opens or a map is picked; with it off, riding alone never fetches it. Lobbies live on the leaderboard Worker (Durable Objects,
// one per lobby). This module joins one, sends this rider's drawn pose 5
// times a second (two samples a message), draws the others from their
// messages only, and runs the chat, the lobby's scores and the developer's
// hits. Nothing here touches the sim: the one way in is a hit from the
// developer's rifle, which main turns into a crash (sim/skier.ts knockDown).

export interface MultiplayerHooks {
  scene: Scene;
  hud: HTMLElement;
  push(screen: Screen): void;
  back(): void;
  /** The board name, or '' (a stand-in name is used). */
  name(): string;
  /** The outfit as outfit.v1's JSON. */
  outfitJson(): string;
  /** The developer's code while the powers are live, else null. */
  devCode(): string | null;
  mapName(id: string): string;
  currentMap(): string | null;
  /** Loads the map (or keeps the one ridden) and closes the menus; false if it couldn't. */
  loadMap(id: string): Promise<boolean>;
  hf(): Heightfield | null;
  detail(): Detail;
  /** The riding keys off (typing in the chat) or on. */
  ridingKeys(on: boolean): void;
  /** In a lobby or not (main shows the pause menu's Lobby plank). */
  inLobby(on: boolean): void;
  toast(text: string): void;
  /** The chat key's label, for the hint. */
  chatKey(): string;
  /** The snowball key's label (milestone 34; the pad's button while a pad was used last), or 'none'. */
  snowballKey(): string;
  /** Reading other riders' painted gear (main's core/customSkis.ts and customWear.ts). */
  paint: PaintKit;
  /** Milestone 34: the game's sound (snowballs play on its bus), a burst of snow at `at` (`share` of a full one), and this rider hit (the combo banks). */
  audio(): AudioEngine | null;
  puff(at: Vector3, share: number): void;
  /** One flake behind a ball in flight (milestone 34). */
  fleck(at: Vector3, vel: Vector3): void;
  snowballHit(): void;
}

export interface Multiplayer {
  /** The map select's pick with "Ride with others" on: the map's lobby list; '' (the title's and pause's Lobbies, milestone 33) every map's. */
  openLobbies(map: string): void;
  /**
   * Milestone 38's quick join: the busiest open lobby on this map that isn't
   * full, or a new open one, with no list in between (main loads the map at
   * the same time). Blocked, offline, full today or past `quickJoinCap`: a
   * toast, and riding alone goes on.
   */
  quickJoin(map: string): void;
  /** Pause's Lobby plank: who's here, mute, leave. */
  openRoom(): void;
  /** Milestone 33, the map select's counts: each map's open lobbies and riders, from one request. */
  lobbyCounts(): Promise<Map<string, { lobbies: number; riders: number }>>;
  leave(): void;
  readonly joined: boolean;
  readonly typing: boolean;
  /** Each drawn frame: sends this rider's pose (unless `waits`) and draws the others (hidden while `alone`: the Locker's preview, milestone 33). */
  frame(pose: SkierPose, camera: Camera, realDt: number, waits: boolean, alone: boolean): void;
  /** A hit from the developer's rifle waiting to be taken (the direction it came along), or null. */
  takeHit(): { x: number; z: number } | null;
  /**
   * The corner map's dots (milestone 33): for each other rider drawn on this
   * map, x, z, away (1 or 0) and the jacket's color into `out`, `stride`
   * numbers apart, at most `max`. Returns how many. Allocates nothing.
   */
  riderSpots(out: Float32Array, stride: number, max: number): number;
  /** The other riders on this map with their names, for the full trail map (opened now and then, so it may allocate). */
  riderMarks(): MapRider[];
  /** The developer's shot along `dir` (unit): the distance to the rider it hits (and the hit is sent), or -1. */
  shoot(from: Vector3, dir: Vector3, range: number): number;
  openChat(): void;
  /** The snowball key (milestone 34): a throw at the nearest rider ahead, at most every CONFIG.mp.snowball.every s; nothing outside a lobby. */
  throwBall(): void;
  /** A combo was banked: the lobby hears the best this visit and the last trick. */
  banked(total: number, trick: string): void;
  /** The map being ridden changed (or none): leaving the lobby's map leaves the lobby. */
  mapChanged(id: string | null): void;
  /** The lobby list and the lobby screen (main adds them to the menus). */
  readonly screens: readonly Screen[];
  /** Joins a lobby by code (the lobby list's way in; dev builds' hook too). */
  join(code: string): void;
  /** What this game sees, for play-tests (dev builds' hook). */
  debug(): unknown;
  /** The ?perf readout's network line (ping, messages and bytes a second, the others' delay), or null outside a lobby. Called every few seconds; may allocate. */
  netText(): string | null;
}

interface Lobby {
  code: string;
  map: string;
  title: string;
  open: boolean;
  you: number;
}

let created = 0;

export function createMultiplayer(h: MultiplayerHooks): Multiplayer {
  const M = CONFIG.mp;
  setPaintKit(h.paint);
  const riders: Remote[] = [];
  const scene = new RiderScene(h.scene);
  const hud = new MpHud(h.hud, {
    send: (text) => say(text),
    typing: (on) => h.ridingKeys(!on),
  });
  hud.setSizes(M.chatLines, M.chatShow);
  const token = Math.random().toString(36).slice(2, 12).padEnd(10, '0');
  const standIn = `Rider ${String(1000 + Math.floor(Math.random() * 9000))}`;
  let lobby: Lobby | null = null;
  /** The lobby being joined (until welcomed), and whether its screen is waiting on it. */
  let joining = '';
  let best = 0;
  let pendingHit: { x: number; z: number } | null = null;
  let seq = 0;
  const a = createSample();
  const b = createSample();
  const lastB = createSample();
  let sampleClock = 0;
  let taken = 0;
  let keepClock = 0;
  let hasLast = false;
  const inA = createSample();
  const inB = createSample();
  const muted = new Set<string>();
  /** Milestone 38: the map a quick join is for ('' when none is under way), and its time cap. */
  let quick = '';
  let quickTurn = 0;
  let quickTimer = 0;
  /** Messages sent (state and keep-alives), for the budget's measurement (dev hook `mpDebug`). */
  let sentStates = 0;
  let sentKeeps = 0;
  /** The Worker answered without the every-map list (deployed before milestone 33): each map is asked instead. */
  let oldList = false;

  const myName = (): string => h.name() || standIn;

  // Snowballs (milestone 34). The latest frame's pose, camera and wait, which a throw and a ball aimed here read.
  const S = M.snowball;
  let seenPose: SkierPose | null = null;
  let seenCam: Camera | null = null;
  let seenWaits = true;
  let thrownAt = -Infinity;
  const hand = new Vector3();
  const facing = new Vector3();
  const hearFrom = (at: Vector3): number => (seenCam ? seenCam.position.distanceTo(at) : 0);
  const balls = new Snowballs(h.scene, {
    hitMe: (thrower, at) => {
      // This game decided it: the lobby hears, the combo banks, and it shows here.
      link.sendText(JSON.stringify({ t: 'bh', by: thrower }));
      h.snowballHit();
      h.puff(at, 1);
      playBall(h.audio(), 'hit', 0);
      hud.line('', `Hit by ${riderById(thrower)?.name ?? 'a snowball'}!`);
    },
    splat: (at, onRider) => {
      h.puff(at, onRider ? 1 : S.snowShare);
      playBall(h.audio(), 'hit', hearFrom(at));
    },
    trail: (at, vel) => h.fleck(at, vel),
  });
  /** Another rider's drawn pose, for a ball aimed at them. */
  const drawnPose = (id: number): SkierPose | null => {
    const r = riderById(id);
    return r && r.hasPose && !r.gone ? r.pose : null;
  };

  const link = new Link({
    hello: () => {
      const dev = h.devCode();
      return JSON.stringify({ t: 'hi', name: myName(), outfit: h.outfitJson(), token, ...(dev ? { dev } : {}) });
    },
    state: (data) => {
      const head = decodeState(data, inA, inB);
      if (head < 0) return;
      const r = riderById(Math.floor(head / 65536));
      if (!r) return;
      const now = performance.now() / 1000;
      heard(r, now);
      r.timeline.take(head & 0xffff, inA, inB, now);
    },
    keep: (id) => {
      const r = riderById(id);
      if (r) heard(r, performance.now() / 1000);
    },
    message: (m) => onMessage(m),
    feed: (on) => {
      feedOn = on;
      if (!on) return;
      // The others' movement is back after the tab was hidden: whoever the lobby still lists is here (anyone who left was said to).
      const now = performance.now() / 1000;
      for (const r of riders) if (!r.gone) r.heard = now;
    },
    status: (state, text) => {
      if (state === 'joined') {
        hud.status(lobbyChip(), false);
        return;
      }
      if (state === 'retrying') {
        hud.status(text || 'Connection lost. Rejoining…', true);
        if (joining && !lobby) list.say(text);
        return;
      }
      if (state === 'connecting') {
        hud.status(lobby ? 'Rejoining…' : '', false);
        return;
      }
      // Closed: left on purpose (no text), or refused.
      const was = lobby !== null;
      if (text) {
        if (quick && !was) quickFail(text);
        else if (joining && !was) {
          list.say(text);
          list.done();
        } else hud.line('', text);
      }
      endLobby();
      hud.status(was && text ? text : '', true);
      if (was && text) window.setTimeout(() => !lobby && hud.status(''), 8000);
    },
  });

  const list = new LobbyListScreen({
    list: (map) => (map ? mapLobbies(map) : everyLobby()),
    mapName: h.mapName,
    ping: async (code) => {
      const start = performance.now();
      try {
        await lobbyApi('GET', '/v1/mp/lobby', { code });
        return performance.now() - start;
      } catch {
        return -1;
      }
    },
    current: () => lobby?.code ?? '',
    pings: M.listPings,
    create: async (map, title, open) => (await lobbyApi<{ code: string }>('POST', '/v1/mp/create', {}, { map, title, open })).code,
    join: (code) => {
      // Leaving any lobby first closes it, which clears `joining`: set it after.
      link.join(code);
      joining = code;
    },
    back: h.back,
    errorText: lobbyErrorText,
    suggestTitle: () => suggestTitle(),
    every: M.listEvery,
  });

  async function mapLobbies(map: string): Promise<LobbyEntry[]> {
    return (await lobbyApi<{ lobbies: LobbyEntry[] }>('GET', '/v1/mp/lobbies', { map })).lobbies;
  }

  /** Every map's open lobbies in one request (milestone 33); a Worker from before it refuses a missing map, and then each map is asked (until it's redeployed). */
  async function everyLobby(): Promise<LobbyEntry[]> {
    if (!oldList) {
      try {
        return (await lobbyApi<{ lobbies: LobbyEntry[] }>('GET', '/v1/mp/lobbies', {})).lobbies;
      } catch (err) {
        if (!(err instanceof LobbyError && err.status === 400)) throw err;
        oldList = true;
      }
    }
    const lists = await Promise.all(MP_MAPS.map(async (map) => (await mapLobbies(map)).map((l) => ({ ...l, map }))));
    return lists.flat().sort((a, b) => b.riders - a.riders || b.at - a.at);
  }

  const room = new RoomScreen({
    info: () => {
      if (!lobby) return null;
      const now = performance.now() / 1000;
      const out: RoomRider[] = [{ id: lobby.you, name: myName(), best, trick: lastTrick, muted: false, away: false, you: true }];
      for (const r of riders) if (!r.gone) out.push({ id: r.id, name: r.name, best: r.best, trick: r.trick, muted: r.muted, away: now - r.heard > M.away, you: false });
      return { title: lobby.title, code: lobby.code, open: lobby.open, riders: out };
    },
    mute: (id, on) => {
      const r = riderById(id);
      if (!r) return;
      r.muted = on;
      if (on) muted.add(r.name.toLowerCase());
      else muted.delete(r.name.toLowerCase());
    },
    leave: () => {
      leave();
      h.back();
      h.toast('Left the lobby');
    },
    back: h.back,
    tip: () => snowballTip(),
  });
  let lastTrick = '';

  /** The snowball tip (milestone 34): on joining, and on the Lobby screen. */
  function snowballTip(): string {
    const key = h.snowballKey();
    return key === 'none'
      ? 'Tip: bind a key or button to Snowball in Settings to throw snowballs at the riders here.'
      : `Tip: press ${key} to throw a snowball at the nearest rider ahead. A hit banks their combo.`;
  }

  /** Whether the lobby sends the others' movement (off while this tab is hidden: connection.ts). */
  let feedOn = true;
  /** The ?perf line's last reading (netText): when, and the counts then (messages and bytes in, out, frames drawn late). */
  let netAt = performance.now() / 1000;
  const netLast = [0, 0, 0, 0, 0];
  // Riders silent past `remove` are taken off the slope and the list (checked once a second, not per frame).
  // They're kept, though: a tab back from the background speaks again on the same connection, and shows at once.
  // Not while the others' movement is paused: their silence is ours.
  const sweep = window.setInterval(() => {
    if (!feedOn) return;
    const now = performance.now() / 1000;
    for (const r of riders) {
      if (!r.gone && now - r.heard > M.remove) {
        r.gone = true;
        hud.line('', `${r.name} dropped out (no signal)`);
        hud.status(lobbyChip());
        room.update();
      }
    }
  }, 1000);
  void sweep;

  /** Something came from `r`: a rider who had dropped out is back. */
  function heard(r: Remote, now: number): void {
    r.heard = now;
    if (!r.gone) return;
    r.gone = false;
    hud.line('', `${r.name} is back`);
    hud.status(lobbyChip());
    room.update();
  }

  function riderById(id: number): Remote | undefined {
    for (const r of riders) if (r.id === id) return r;
    return undefined;
  }

  function lobbyChip(): string {
    if (!lobby) return '';
    let n = 1;
    for (const r of riders) if (!r.gone) n++;
    return `${lobby.title} · ${n} rider${n === 1 ? '' : 's'}${lobby.open ? '' : ` · code ${lobby.code}`}`;
  }

  function addRider(o: Record<string, unknown>): void {
    const id = Number(o.id);
    const name = typeof o.name === 'string' ? o.name : '?';
    const outfitJson = typeof o.outfit === 'string' ? o.outfit : '{}';
    if (!Number.isInteger(id) || riderById(id)) return;
    const now = performance.now() / 1000;
    const r = new Remote(id, name, outfitJson, stockLook(outfitJson), ++created, now - (Number(o.quiet) || 0));
    r.best = Number(o.best) || 0;
    r.trick = typeof o.trick === 'string' ? o.trick : '';
    r.muted = muted.has(name.toLowerCase());
    riders.push(r);
    // Painted gear: read from the look saved under their board name (not a stand-in's).
    if (paints(outfitJson) && !/^Rider \d{4}$/.test(name)) {
      void lookText(name).then((text) => {
        if (!riders.includes(r) || !text) return;
        r.worn = paintedLook(outfitJson, text, r.n);
        r.look = r.worn.outfit;
        r.color.set(farColor(r.look));
      });
    }
  }

  function dropRider(i: number): void {
    const r = riders[i]!;
    scene.remove(r);
    if (r.worn) freeLook(r.worn);
    riders.splice(i, 1);
  }

  function clearRiders(): void {
    for (let i = riders.length - 1; i >= 0; i--) dropRider(i);
  }

  function onMessage(m: Record<string, unknown>): void {
    switch (m.t) {
      case 'welcome': {
        const map = String(m.map);
        const first = !lobby || lobby.code !== m.code;
        lobby = { code: String(m.code), map, title: String(m.title), open: m.open === true, you: Number(m.you) };
        clearRiders();
        balls.clear();
        if (Array.isArray(m.riders)) for (const r of m.riders as Record<string, unknown>[]) addRider(r);
        link.welcomed();
        h.inLobby(true);
        prepareBallSounds();
        hasLast = false;
        if (first) {
          hud.line('', `Joined ${lobby.title}. Press ${h.chatKey()} to chat.`);
          hud.line('', snowballTip());
          if (best > 0) link.sendText(JSON.stringify({ t: 's', best, trick: lastTrick }));
        } else hud.line('', 'Back in the lobby.');
        hud.status(lobbyChip());
        const code = lobby.code;
        const quickly = quick !== '';
        stopQuick();
        if (joining) {
          joining = '';
          list.done();
          list.say('');
          // A quick join's map is already loading or loaded (main started it with the pick).
          if (!quickly)
            void h.loadMap(map).then((ok) => {
              if (!ok && lobby?.code === code) {
                leave();
                hud.line('', "Couldn't load the lobby's map.");
              }
            });
        }
        room.update();
        return;
      }
      case 'join': {
        const r = m.r as Record<string, unknown> | undefined;
        if (!r) return;
        addRider(r);
        // Alone until now, only keep-alives went out: send the pose at once.
        hasLast = false;
        hud.line('', `${String(r.name)} joined`);
        hud.status(lobbyChip());
        room.update();
        return;
      }
      case 'leave': {
        const i = riders.findIndex((r) => r.id === m.id);
        if (i < 0) return;
        hud.line('', `${riders[i]!.name} left`);
        dropRider(i);
        hud.status(lobbyChip());
        room.update();
        return;
      }
      case 'c': {
        const id = Number(m.id);
        const text = typeof m.text === 'string' ? m.text : '';
        if (lobby && id === lobby.you) return hud.line(myName(), text);
        const r = riderById(id);
        if (r && !r.muted) hud.line(r.name, text);
        return;
      }
      case 'c-slow':
        return hud.line('', 'Wait a moment between messages.');
      case 'c-no':
        return hud.line('', "That message wasn't sent.");
      case 's': {
        const r = riderById(Number(m.id));
        if (!r) return;
        r.best = Number(m.best) || 0;
        r.trick = typeof m.trick === 'string' ? m.trick : '';
        room.update();
        return;
      }
      case 'hit': {
        const x = Number(m.x) || 0;
        const z = Number(m.z) || 0;
        pendingHit = { x, z };
        hud.line('', `Shot by ${String(m.by)}!`);
        return;
      }
      case 'b': {
        // Someone threw a snowball (milestone 34): fly it here from them as drawn.
        const r = riderById(Number(m.id));
        if (!lobby || !r || !r.hasPose || r.gone || h.currentMap() !== lobby.map) return;
        const to = Number(m.to) || 0;
        Snowballs.hand(r.pose, hand);
        if (to === lobby.you) {
          // At this rider: aimed at where they really are, and this game decides the hit (none while a menu is open).
          if (seenPose && !seenWaits) balls.throwAt(r.id, to, true, hand, seenPose.position, seenPose.velocity);
        } else {
          const t = to > 0 ? drawnPose(to) : null;
          if (t) balls.throwAt(r.id, to, false, hand, t.position, t.velocity);
          else balls.throwAhead(r.id, hand, Number(m.x) || 0, Number(m.z) || 0);
        }
        h.puff(hand, S.throwShare);
        playBall(h.audio(), 'throw', hearFrom(hand));
        return;
      }
      case 'bh': {
        // A rider said a snowball hit them (their game decides).
        if (!lobby) return;
        const target = riderById(Number(m.id));
        const by = Number(m.by);
        if (!target) return;
        if (!balls.confirm(by, target.id) && target.hasPose && h.currentMap() === lobby.map) {
          h.puff(target.pose.center, 1);
          playBall(h.audio(), 'hit', hearFrom(target.pose.center));
        }
        if (by === lobby.you) hud.line('', `You hit ${target.name}`);
        else hud.line('', `${riderById(by)?.name ?? 'Someone'} hit ${target.name}`);
        return;
      }
      default:
        return;
    }
  }

  function endLobby(): void {
    const was = lobby !== null;
    lobby = null;
    joining = '';
    clearRiders();
    balls.clear();
    hud.close();
    if (was) h.inLobby(false);
    room.update();
  }

  function leave(): void {
    stopQuick();
    leaveLobby();
  }

  /** Leaves the lobby (or the join under way) without touching a quick join's wait. */
  function leaveLobby(): void {
    if (!lobby && !joining) return;
    link.leave();
    endLobby();
    hud.status('');
  }

  /** Ends a quick join's wait (joined, failed or given up), so a later refusal reads as a normal one. */
  function stopQuick(): void {
    quick = '';
    quickTurn++;
    clearTimeout(quickTimer);
    quickTimer = 0;
  }

  /** A quick join that didn't make it: leave the half-made join and say so; riding alone goes on. */
  function quickFail(text: string): void {
    if (!quick) return;
    stopQuick();
    if (joining && !lobby) leave();
    h.toast(/alone/i.test(text) ? text : `${text} Riding alone.`);
  }

  async function quickJoin(map: string): Promise<void> {
    // Already riding with others here: stay.
    if (lobby && lobby.map === map && !joining) return;
    stopQuick();
    quick = map;
    const turn = quickTurn;
    quickTimer = window.setTimeout(() => quickFail("Multiplayer didn't answer in time."), M.quickJoinCap * 1000);
    let code: string;
    try {
      // The list comes fullest first; two riders making a lobby at once end up in two, and later joins go to the busier one.
      const open = (await mapLobbies(map)).find((l) => l.riders < ROOM_MAX);
      if (turn !== quickTurn) return;
      code = open ? open.code : (await lobbyApi<{ code: string }>('POST', '/v1/mp/create', {}, { map, title: suggestTitle(), open: true })).code;
      if (turn !== quickTurn) return;
    } catch (err) {
      if (turn === quickTurn) quickFail(lobbyErrorText(err));
      return;
    }
    // Leaving any lobby first closes it, which clears `joining`: set it after.
    link.join(code);
    joining = code;
  }

  function suggestTitle(): string {
    return `${myName()}'s lobby`.slice(0, 24);
  }

  function say(raw: string): void {
    const text = tidyChat(raw);
    if (!text) return;
    if (!chatAllowed(text)) {
      hud.line('', "That message wasn't sent.");
      return;
    }
    link.sendText(JSON.stringify({ t: 'c', text }));
  }

  /** Whether A and B round to what was last sent (standing still): then a keep-alive does instead. */
  function unchanged(): boolean {
    if (!hasLast) return false;
    for (let i = 0; i < FIELD_COUNT; i++) {
      const s = SCALE[i]!;
      const l = Math.round(lastB[i]! * s);
      if (Math.round(a[i]! * s) !== l || Math.round(b[i]! * s) !== l) return false;
    }
    return true;
  }

  return {
    screens: [list, room],
    get joined() {
      return lobby !== null;
    },
    get typing() {
      return hud.typing;
    },
    openLobbies(map) {
      list.prepare(map, map ? h.mapName(map) : '');
      h.push(list);
    },
    quickJoin(map) {
      void quickJoin(map);
    },
    openRoom() {
      h.push(room);
    },
    async lobbyCounts() {
      const out = new Map<string, { lobbies: number; riders: number }>();
      for (const l of await everyLobby()) {
        if (!l.map) continue;
        const c = out.get(l.map) ?? { lobbies: 0, riders: 0 };
        c.lobbies++;
        c.riders += l.riders;
        out.set(l.map, c);
      }
      return out;
    },
    leave,
    frame(pose, camera, realDt, waits, alone) {
      const now = performance.now() / 1000;
      seenPose = pose;
      seenCam = camera;
      seenWaits = waits;
      if (!lobby) {
        if (riders.length) clearRiders();
        return;
      }
      const sending = link.state === 'joined';
      // Milestone 38: alone in the lobby (nobody here, or only riders gone silent), nobody needs the pose: a keep-alive now and then instead.
      let nobody = true;
      for (const r of riders) if (!r.gone) nobody = false;
      const keepEvery = nobody ? M.aloneKeepAlive : M.keepAlive;
      if (nobody) hasLast = false;
      if (sending && !waits && h.currentMap() === lobby.map) {
        sampleClock += realDt;
        // After a long frame (a hitch, a tab back from hidden), start sampling afresh rather than in a burst.
        if (sampleClock > 0.5) sampleClock = 1 / M.sampleRate;
        while (sampleClock >= 1 / M.sampleRate) {
          sampleClock -= 1 / M.sampleRate;
          // What's left on the clock is how long ago this sample was due: wire.ts moves the position back by it.
          sampleFromPose(taken % 2 === 0 ? a : b, pose, sampleClock);
          taken++;
          if (taken % M.samplesPerMessage !== 0) continue;
          if (nobody || unchanged()) {
            keepClock += M.samplesPerMessage / M.sampleRate;
            if (keepClock >= keepEvery) {
              keepClock = 0;
              link.sendText('k');
              sentKeeps++;
            }
            continue;
          }
          keepClock = 0;
          link.sendBinary(encodeState(seq, a, b));
          sentStates++;
          seq = (seq + 1) & 0xffff;
          lastB.set(b);
          hasLast = true;
        }
      } else if (sending) {
        // A menu open, the map loading: still here, just not moving.
        keepClock += realDt;
        if (keepClock >= keepEvery) {
          keepClock = 0;
          link.sendText('k');
          sentKeeps++;
        }
      }
      const hf = h.hf();
      const here = h.currentMap() === lobby.map;
      if (!here || alone) scene.hide(riders);
      else scene.frame(riders, camera, hf, h.detail(), now, realDt);
      // Snowballs fly on real time; none aimed here counts while the game waits (a menu open).
      if (waits) balls.dropMine();
      balls.frame(realDt, here ? hf : null, here ? pose : null, drawnPose, here && !alone);
    },
    throwBall() {
      const me = seenPose;
      const cam = seenCam;
      if (!lobby || link.state !== 'joined' || h.currentMap() !== lobby.map || !me || !cam || seenWaits || me.bailed) return;
      const now = performance.now() / 1000;
      if (now - thrownAt < S.every) return;
      thrownAt = now;
      Snowballs.hand(me, hand);
      // Where the camera faces, flat (the rider's heading if it looks straight down).
      cam.getWorldDirection(facing);
      facing.y = 0;
      if (facing.lengthSq() < 1e-6) facing.set(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
      facing.normalize();
      // The nearest rider within range and the cone ahead.
      const cone = Math.cos((S.cone * Math.PI) / 180);
      let target: Remote | null = null;
      let nearest = S.range;
      for (const r of riders) {
        if (r.gone || !r.hasPose || r.away || r.pose.bailed) continue;
        const p = r.pose.position;
        const dx = p.x - me.position.x;
        const dz = p.z - me.position.z;
        const flat = Math.hypot(dx, dz);
        const d = Math.hypot(flat, p.y - me.position.y);
        if (d >= nearest || flat < 0.01 || (dx * facing.x + dz * facing.z) / flat < cone) continue;
        target = r;
        nearest = d;
      }
      if (target) balls.throwAt(lobby.you, target.id, false, hand, target.pose.position, target.pose.velocity);
      else balls.throwAhead(lobby.you, hand, facing.x, facing.z);
      link.sendText(JSON.stringify({ t: 'b', to: target?.id ?? 0, x: Math.round(facing.x * 1000) / 1000, z: Math.round(facing.z * 1000) / 1000 }));
      h.puff(hand, S.throwShare);
      playBall(h.audio(), 'throw', 0);
    },
    riderSpots(out, stride, max) {
      if (!lobby || h.currentMap() !== lobby.map) return 0;
      let n = 0;
      for (const r of riders) {
        if (n >= max) break;
        if (r.gone || !r.hasPose) continue;
        const k = n * stride;
        out[k] = r.pose.position.x;
        out[k + 1] = r.pose.position.z;
        out[k + 2] = r.away ? 1 : 0;
        out[k + 3] = r.color.getHex();
        n++;
      }
      return n;
    },
    riderMarks() {
      const out: MapRider[] = [];
      if (!lobby || h.currentMap() !== lobby.map) return out;
      for (const r of riders) {
        if (r.gone || !r.hasPose) continue;
        out.push({ x: r.pose.position.x, z: r.pose.position.z, color: r.color.getHex(), name: r.name, away: r.away });
      }
      return out;
    },
    takeHit() {
      const hit = pendingHit;
      pendingHit = null;
      return hit;
    },
    shoot(from, dir, range) {
      if (!lobby) return -1;
      const r = shootRiders(riders, from, dir, range);
      if (!r) return -1;
      const flat = Math.hypot(dir.x, dir.z) || 1;
      link.sendText(JSON.stringify({ t: 'h', to: r.id, x: dir.x / flat, z: dir.z / flat }));
      return hitAt.d;
    },
    openChat() {
      if (lobby && link.state === 'joined') hud.openChat();
    },
    banked(total, trick) {
      const t = trick.slice(0, TRICK_MAX);
      lastTrick = trickOk(t) ? t : '';
      best = Math.min(BEST_MAX, Math.max(best, Math.round(total)));
      if (lobby) link.sendText(JSON.stringify({ t: 's', best, trick: lastTrick }));
      room.update();
    },
    join(code) {
      link.join(code);
      joining = code;
    },
    debug() {
      const now = performance.now() / 1000;
      return {
        state: link.state,
        lobby,
        quick,
        sentStates,
        sentKeeps,
        balls: balls.flying,
        thrownAgo: Math.round((now - thrownAt) * 10) / 10,
        riders: riders.map((r) => ({
          id: r.id,
          name: r.name,
          away: r.away,
          full: r.full,
          drawn: r.hasPose,
          dist: Math.round(Math.sqrt(r.d2)),
          delay: Math.round(r.timeline.delay * 1000),
          jitter: Math.round(r.timeline.jitter * 1000),
          held: r.timeline.held,
          quiet: Math.round((now - r.heard) * 10) / 10,
          bailed: r.pose.bailed,
          grab: r.pose.grab,
          x: Math.round(r.pose.position.x * 1000) / 1000,
          z: Math.round(r.pose.position.z * 1000) / 1000,
          best: r.best,
          trick: r.trick,
        })),
        net: { ...link.stats, feedOn },
      };
    },
    netText() {
      if (!lobby) return null;
      const st = link.stats;
      const now = performance.now() / 1000;
      const span = Math.max(0.001, now - netAt);
      const rate = (n: number): string => (n / span).toFixed(n / span < 10 ? 1 : 0);
      const kb = (n: number): string => (n / span / 1024).toFixed(1);
      let shown = 0;
      let delay = 0;
      let jitter = 0;
      let held = 0;
      for (const r of riders) {
        if (r.gone) continue;
        shown++;
        delay += r.timeline.delay;
        jitter += r.timeline.jitter;
        held += r.timeline.held;
      }
      let text = `net ${st.rtt > 0 ? Math.round(st.rtt) : '–'} ms ping · in ${rate(st.inMsgs - netLast[0]!)}/s ${kb(st.inBytes - netLast[1]!)} kB/s · out ${rate(st.outMsgs - netLast[2]!)}/s ${kb(st.outBytes - netLast[3]!)} kB/s`;
      if (shown > 0) {
        text += ` · ${shown} riders, delay ${Math.round((delay / shown) * 1000)} ms, jitter ${Math.round((jitter / shown) * 1000)} ms, late ${rate(Math.max(0, held - netLast[4]!))} frames/s`;
      }
      if (link.state !== 'joined') text += ` · ${link.state}`;
      netAt = now;
      netLast[0] = st.inMsgs;
      netLast[1] = st.inBytes;
      netLast[2] = st.outMsgs;
      netLast[3] = st.outBytes;
      netLast[4] = held;
      return text;
    },
    mapChanged(id) {
      // A quick join for another map (picked, then another map loaded): give it up quietly.
      if (quick && id !== quick) leave();
      if (lobby && id !== lobby.map && !joining) {
        // A quick join to this map is under way: it says "Joined" soon.
        if (quick === id) leaveLobby();
        else {
          leave();
          h.toast('Left the lobby');
        }
      }
    },
  };
}
