import { nameKey, nameProblem, tidyName } from '../../src/core/playerName.ts';
import { boardKind, LIST_MAX, LOOK_FORMAT, OUTFIT_MAX, RANK_LIMIT, SKIS_MAX, valueInRange } from '../../src/online/limits.ts';
import { FirestoreStore } from './firestore.ts';
import { jsonBody, Refused, type RateLimit } from './http.ts';
import { changeCode, DevKey, nameOk, needCode } from './devkey.ts';
import { marketRoute, restoreHidden, type MarketEnv } from './market.ts';
import { CLOSE, CODE_LENGTH, CODE_FORMAT, CODE_LETTERS, LIST_ALL, lobbyTitleProblem, MP_MAPS, tidyTitle } from '../../src/online/mpRules.ts';
import { Lobbies } from './lobbies.ts';
import { MESSAGE_MAX, quotaError, refusedSocket, Room, type LobbyMeta } from './room.ts';
import { Stats } from './stats.ts';
import { TAB_ID_FORMAT } from '../../src/online/statsRules.ts';
import { beats, MemoryStore, type Row, type Store } from './store.ts';

// The leaderboard API: a Cloudflare Worker between the game and Firestore,
// and the only way into the database (firestore.rules refuses everyone
// else). It checks every request the way the game does (board ids, ranges,
// the look's format and sizes, and the name with its word filter, from the
// game's own modules), ranks entries, and keeps an entry from ever getting
// worse. Each address gets a few hundred reads and a few dozen writes a
// minute (a whole classroom shares one address, so the limits are loose).
//
//   GET  /v1/top?board=&n=           the best n entries, ranked
//   GET  /v1/entry?board=&name=      one name's entry, ranked, or null
//   GET  /v1/search?board=&q=&n=     names starting with q, ranked
//   POST /v1/post   {board, name, value, look, code?}
//   GET  /v1/look?name=              the look saved under a name, or null
//   PUT  /v1/look   {name, outfit, skis, code?}
//   (The developer's name, and names that read the same, need the developer's code: devkey.ts nameOk.)
//   /v1/market...                    the marketplace (milestone 24: market.ts)
//   POST /v1/dev/remove {board, name, code}   delete a name's entry from a board (the developer, 2026-12-08)
//   POST /v1/dev/code   {code, next}          change the developer's code (devkey.ts)
//   GET  /v1/dev/reset?key=          forget the changed code (only while the DEV_RESET secret is set)
//   GET  /v1/stats?id=&visit=1       the tracker (milestone 38: stats.ts): check in, get riding now, today, all time
//   GET  /v1/mp/lobbies?map=         a map's open lobbies (multiplayer, milestone 27: lobbies.ts); no map: every map's (milestone 33)
//   GET  /v1/mp/lobby?code=          one lobby's map, title and riders
//   POST /v1/mp/create {map, title, open}   a new lobby: its code
//   GET  /v1/mp/join?code=           the lobby's WebSocket (room.ts)
//   GET  /v1/mp/hello                the socket test's plain HTTPS check
//   GET  /v1/mp/echo?fan=            the socket test: a WebSocket to an echo
//   POST /v1/mp/poll?id=&fan=        the same echo over plain HTTPS (polling)
//
// Every request takes set=live or set=test (?boards=test in the game).
// A daily cron (wrangler.jsonc "triggers") brings back marketplace items
// hidden by reports a week ago, in both sets.

export interface Env extends MarketEnv {
  /** The service account's JSON key (a secret: `npx wrangler secret put GCP_SERVICE_ACCOUNT`). */
  GCP_SERVICE_ACCOUNT?: string;
  /** The Firebase project. */
  PROJECT_ID: string;
  /** "firestore", or "memory" for local play-tests (`npm run dev`). */
  STORE: string;
  /** Pages allowed to call the API, comma separated ("http://localhost:*": any port). */
  ALLOWED_ORIGINS: string;
  READS?: RateLimit;
  WRITES?: RateLimit;
  /** Multiplayer (milestone 27): one Durable Object per lobby, and one list of open lobbies per map. */
  ROOMS: DurableObjectNamespace<Room>;
  LOBBIES: DurableObjectNamespace<Lobbies>;
  /** The tracker (milestone 38): one object per set, `stats-live` and `stats-test`. */
  STATS: DurableObjectNamespace<Stats>;
  /** Set only to recover a forgotten changed code (worker/README.md); unset otherwise. */
  DEV_RESET?: string;
}

export { DevKey, Lobbies, Room, Stats };

/** The local store lives as long as the dev Worker does. */
const memory = new MemoryStore();

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const origin = request.headers.get('Origin');
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    // An entry ending in ":*" allows any port (the local dev server moves when its port is taken).
    const ok = (o: string): boolean => allowed.some((a) => a === o || (a.endsWith(':*') && o.startsWith(a.slice(0, -1)) && /^\d+$/.test(o.slice(a.length - 1))));
    const cors = origin && ok(origin) ? origin : null;
    if (origin && !cors) return reply(403, { error: 'origin' }, null);
    if (request.method === 'OPTIONS') return preflight(cors);
    // Sockets first: a 101 answer's headers can't be changed afterwards.
    if (new URL(request.url).pathname.startsWith('/v1/mp/')) return multiplayer(request, env, cors);
    try {
      const body = await route(request, env, ctx);
      if (body instanceof Response) {
        for (const [k, v] of Object.entries(corsHeaders(cors))) body.headers.set(k, v);
        return body;
      }
      return reply(200, body, cors);
    } catch (err) {
      if (err instanceof Refused) return reply(err.status, { error: err.message }, cors);
      console.error(err);
      return reply(502, { error: 'store' }, cors);
    }
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    for (const test of [false, true]) {
      try {
        const back = await restoreHidden(storeFor(env, test));
        if (back) console.log(`Marketplace: ${back} hidden item(s) back in ${test ? 'test' : 'live'}`);
      } catch (err) {
        console.error(err);
      }
    }
  },
};

/** Milestone 27's routes: lobbies, joining one, and the socket test (an echo, its HTTPS check and its polling route). */
async function multiplayer(request: Request, env: Env, cors: string | null): Promise<Response> {
  const url = new URL(request.url);
  const socket = request.headers.get('Upgrade') === 'websocket';
  const who = request.headers.get('CF-Connecting-IP') ?? 'local';
  const refuse = (status: number, code: string, closeCode: number): Response => (socket ? refusedSocket(closeCode, code) : reply(status, { error: code }, cors));
  // Per address: a whole school shares one, so these allow about 40 riders joining and rejoining (READS: 600 a minute).
  const limiter = request.method === 'POST' && url.pathname === '/v1/mp/create' ? env.WRITES : env.READS;
  if (limiter && !(await limiter.limit({ key: who })).success) return refuse(429, 'slow down', CLOSE.tooFast);
  // Local play-tests can ask for the refusals the live Worker gives when the day runs out.
  const force = env.STORE === 'memory' ? url.searchParams.get('force') : null;
  if (force === 'full') return refuse(503, 'full today', CLOSE.fullToday);
  if (force === 'down') return refuse(503, 'down', CLOSE.down);
  const fan = url.searchParams.get('fan') ?? '1';
  if (!/^\d{1,2}$/.test(fan)) return refuse(400, 'fan', CLOSE.bad);
  try {
    switch (`${request.method} ${url.pathname}`) {
      case 'GET /v1/mp/lobbies': {
        // No map: every map's open lobbies, each with its map (milestone 33: one request for the whole list).
        const asked = url.searchParams.get('map');
        if (asked === null) return reply(200, { lobbies: await env.LOBBIES.getByName(LIST_ALL).list(true) }, cors);
        const map = mapParam(asked);
        if (!map) return refuse(400, 'map', CLOSE.bad);
        return reply(200, { lobbies: await env.LOBBIES.getByName(`lobbies-${map}`).list() }, cors);
      }
      case 'GET /v1/mp/lobby': {
        const code = url.searchParams.get('code') ?? '';
        if (!CODE_FORMAT.test(code)) return refuse(400, 'code', CLOSE.bad);
        const info = await env.ROOMS.getByName(`room-${code}`).info();
        return info ? reply(200, { lobby: { code, ...info } }, cors) : refuse(404, 'no lobby', CLOSE.noLobby);
      }
      case 'POST /v1/mp/create': {
        const b = await jsonBody(request);
        const map = mapParam(b.map);
        const title = typeof b.title === 'string' ? tidyTitle(b.title) : '';
        if (!map || lobbyTitleProblem(title) || typeof b.open !== 'boolean') return refuse(400, 'lobby', CLOSE.bad);
        for (let tries = 0; tries < 8; tries++) {
          const code = newCode();
          const meta: LobbyMeta = { code, map, title, open: b.open, created: Date.now() };
          if (await env.ROOMS.getByName(`room-${code}`).init(meta)) return reply(200, { code }, cors);
        }
        return refuse(503, 'busy', CLOSE.down);
      }
      case 'GET /v1/mp/join': {
        if (!socket) return refuse(426, 'websocket', CLOSE.bad);
        const code = url.searchParams.get('code') ?? '';
        if (!CODE_FORMAT.test(code)) return refuse(400, 'code', CLOSE.bad);
        const inner = new Request(request);
        inner.headers.set('X-Mode', 'room');
        return await env.ROOMS.getByName(`room-${code}`).fetch(inner);
      }
      case 'GET /v1/mp/hello': {
        const cf = (request as Request & { cf?: { colo?: string } }).cf;
        return reply(200, { ok: true, colo: cf?.colo ?? 'local' }, cors);
      }
      case 'GET /v1/mp/echo': {
        if (!socket) return refuse(426, 'websocket', CLOSE.bad);
        return await env.ROOMS.get(env.ROOMS.newUniqueId()).fetch(request);
      }
      case 'POST /v1/mp/poll': {
        const id = url.searchParams.get('id') ?? '';
        if (!/^[a-z0-9]{8,16}$/.test(id)) return refuse(400, 'id', CLOSE.bad);
        if (Number(request.headers.get('Content-Length') ?? 0) > MESSAGE_MAX) return refuse(413, 'too big', CLOSE.bad);
        const answer = await env.ROOMS.getByName(`poll-${id}`).fetch(request);
        return new Response(answer.body, { status: answer.status, headers: { ...Object.fromEntries(answer.headers), ...corsHeaders(cors) } });
      }
      default:
        return refuse(404, 'route', CLOSE.bad);
    }
  } catch (err) {
    if (err instanceof Refused) return refuse(err.status, err.message, CLOSE.bad);
    console.error(err);
    return quotaError(err) ? refuse(503, 'full today', CLOSE.fullToday) : refuse(503, 'down', CLOSE.down);
  }
}

function mapParam(value: unknown): string | null {
  return typeof value === 'string' && (MP_MAPS as readonly string[]).includes(value) ? value : null;
}

/** A random lobby code (CODE_FORMAT). */
function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  let code = '';
  for (const b of bytes) code += CODE_LETTERS[b % CODE_LETTERS.length];
  return code;
}

async function route(request: Request, env: Env, ctx: ExecutionContext | undefined): Promise<unknown> {
  const url = new URL(request.url);
  const set = url.searchParams.get('set');
  if (set !== 'live' && set !== 'test') throw new Refused(400, 'set');
  const writing = request.method !== 'GET';
  const limiter = writing ? env.WRITES : env.READS;
  const who = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (limiter && !(await limiter.limit({ key: who })).success) throw new Refused(429, 'slow down');
  const store = storeFor(env, set === 'test');
  const q = url.searchParams;

  if (url.pathname === '/v1/market' || url.pathname.startsWith('/v1/market/')) {
    const answer = await marketRoute(request, url, env, store, set, who, ctx);
    if (!answer) throw new Refused(404, 'route');
    if ('json' in answer) return answer.json;
    // A browse page: its text as kept, and where it came from (memory, edge or miss), for checking the cache.
    const res = reply(200, null, null);
    return new Response(answer.text, { status: 200, headers: { ...Object.fromEntries(res.headers), 'X-Market-Cache': answer.cache } });
  }

  switch (`${request.method} ${url.pathname}`) {
    case 'GET /v1/stats': {
      // A GET, so the browser sends no preflight: one request a check-in.
      const id = q.get('id') ?? '';
      if (!TAB_ID_FORMAT.test(id)) throw new Refused(400, 'id');
      return env.STATS.getByName(`stats-${set}`).checkIn(id, q.get('visit') === '1');
    }
    case 'GET /v1/top': {
      const board = boardParam(q.get('board'));
      const rows = await store.top(board, count(q.get('n')));
      return { entries: rankRun(board, rows) };
    }
    case 'GET /v1/entry': {
      const board = boardParam(q.get('board'));
      const read = await store.entry(board, nameKey(nameParam(q.get('name'), false)));
      return { entry: read ? await ranked(store, board, read.row) : null };
    }
    case 'GET /v1/search': {
      const board = boardParam(q.get('board'));
      const prefix = nameKey(tidyName(q.get('q') ?? ''));
      if (!/^[a-z0-9 _-]{1,16}$/.test(prefix)) throw new Refused(400, 'q');
      const rows = await store.search(board, prefix, count(q.get('n')));
      return { entries: await Promise.all(rows.map((r) => ranked(store, board, r))) };
    }
    case 'POST /v1/post':
      return post(store, await jsonBody(request), env, who);
    case 'POST /v1/dev/remove': {
      // The developer takes a name's entry off one board (the clean or the cheats list).
      const b = await jsonBody(request);
      await needCode(env, b.code, who);
      const board = boardParam(b.board);
      const name = b.name;
      if (typeof name !== 'string' || tidyName(name) !== name || !/^[a-z0-9 _-]{1,16}$/.test(nameKey(name))) throw new Refused(400, 'name');
      await store.deleteEntry(board, nameKey(name));
      return { ok: true };
    }
    case 'POST /v1/dev/code': {
      const b = await jsonBody(request);
      await changeCode(env, b.code, b.next, who);
      return { ok: true };
    }
    case 'GET /v1/dev/reset': {
      if (!env.DEV_RESET || env.DEV_RESET.length < 16 || q.get('key') !== env.DEV_RESET) throw new Refused(403, 'code');
      await env.DEVKEY.getByName('dev').reset();
      return { ok: true, note: 'The DEV_CODE secret is the code again. Now delete DEV_RESET and redeploy.' };
    }
    case 'GET /v1/look': {
      const look = await store.look(nameKey(nameParam(q.get('name'), false)));
      return { look };
    }
    case 'PUT /v1/look': {
      const b = await jsonBody(request);
      const name = nameParam(b.name, true);
      // The developer's name saves a look only with the code (2026-12-11).
      await nameOk(env, name, b.code, who);
      const outfit = jsonText(b.outfit, OUTFIT_MAX, 'outfit');
      const skis = jsonText(b.skis, SKIS_MAX, 'skis');
      await store.putLook(nameKey(name), { name, outfit, skis });
      return { ok: true };
    }
    default:
      throw new Refused(404, 'route');
  }
}

/** Posts a score if it beats the name's entry; answers with the entry that stands, ranked. */
async function post(store: Store, b: Record<string, unknown>, env: Env, who: string): Promise<unknown> {
  const board = boardParam(b.board);
  const name = nameParam(b.name, true);
  // The developer's name posts only with the code (2026-12-11).
  await nameOk(env, name, b.code, who);
  const value = b.value;
  if (typeof value !== 'number' || !valueInRange(boardKind(board)!, value)) throw new Refused(400, 'value');
  const look = b.look;
  if (typeof look !== 'string' || !LOOK_FORMAT.test(look)) throw new Refused(400, 'look');
  const key = nameKey(name);
  // Read, then write only if nothing changed since: two posts racing can't put a worse score back.
  for (let tries = 0; tries < 3; tries++) {
    const old = await store.entry(board, key);
    if (old && !beats(board, value, old.row.value)) return { posted: false, entry: await ranked(store, board, old.row) };
    const row: Row = { name, look, value };
    if (await store.putEntry(board, key, row, old ? old.version : null)) return { posted: true, entry: await ranked(store, board, row) };
  }
  throw new Refused(409, 'busy');
}

function storeFor(env: Env, test: boolean): Store {
  if (env.STORE === 'memory') return memory;
  if (!env.GCP_SERVICE_ACCOUNT) throw new Error('GCP_SERVICE_ACCOUNT is not set');
  return new FirestoreStore(env.PROJECT_ID, env.GCP_SERVICE_ACCOUNT, test);
}

function boardParam(value: unknown): string {
  if (typeof value !== 'string' || !boardKind(value)) throw new Refused(400, 'board');
  return value;
}

/** A name as the game saves it. Posting and saving (`strict`) also need it to pass the word filter. */
function nameParam(value: unknown, strict: boolean): string {
  if (typeof value !== 'string' || tidyName(value) !== value) throw new Refused(400, 'name');
  const problem = nameProblem(value);
  if (problem && (strict || problem !== 'word')) throw new Refused(400, 'name');
  return value;
}

/** A list size: 1 to LIST_MAX (10 when missing). */
function count(value: string | null): number {
  const n = value === null ? 10 : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > LIST_MAX) throw new Refused(400, 'n');
  return n;
}

/** A look part: JSON text no longer than `max`. */
function jsonText(value: unknown, max: number, what: string): string {
  if (typeof value !== 'string' || value.length > max) throw new Refused(400, what);
  try {
    JSON.parse(value);
  } catch {
    throw new Refused(400, what);
  }
  return value;
}

/** A top list ranked in place: equal scores share a rank. */
function rankRun(board: string, rows: Row[]): (Row & { rank: number })[] {
  const out: (Row & { rank: number })[] = [];
  rows.forEach((r, i) => {
    const prev = out[i - 1];
    out.push({ ...r, rank: prev && !beats(board, prev.value, r.value) ? prev.rank : i + 1 });
  });
  return out;
}

/** One entry with its rank: one more than the entries that beat it (null past RANK_LIMIT). */
async function ranked(store: Store, board: string, row: Row): Promise<Row & { rank: number | null }> {
  const above = await store.better(board, row.value);
  return { ...row, rank: above >= RANK_LIMIT ? null : above + 1 };
}

function corsHeaders(origin: string | null): Record<string, string> {
  return origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
}

function preflight(origin: string | null): Response {
  return new Response(null, {
    status: origin ? 204 : 403,
    headers: {
      ...corsHeaders(origin),
      'Access-Control-Allow-Methods': 'GET, POST, PUT',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  });
}

function reply(status: number, body: unknown, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
