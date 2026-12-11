import { CONFIG } from '../config.ts';
import { apiBase } from './address.ts';
import { CLOSE, closeText } from '../online/mpRules.ts';

// The lobby's socket (milestone 27): connects to the leaderboard Worker,
// says hello, and keeps itself honest. Every CONFIG.mp.ping s it sends
// "ping", which Cloudflare answers for free without waking the lobby (the
// answer's round trip is the ping the ?perf readout shows); when a ping goes
// CONFIG.mp.dead s with nothing at all back the socket is treated as dead
// (a closed lid, a Wi-Fi drop: the browser can take minutes to notice),
// closed, and the game rejoins the same lobby, waiting longer each try, a
// little more or less at random so a classroom whose Wi-Fi dropped doesn't
// rejoin all at the same instant. A hidden tab doesn't try (Chrome slows its
// timers to once a second, then a minute); it rejoins the moment the tab
// shows again. While hidden it also asks the lobby to stop sending it the
// others' movement (`{t:'feed'}`: nothing is drawn, so it's wasted Wi-Fi and
// work), and to start again when shown; a Worker from before that ignores
// it. The Worker's own refusals (a full lobby, the day's quota run out) are
// said in plain words and not retried.

const BASE = apiBase();

export type LinkState = 'connecting' | 'joined' | 'retrying' | 'closed';

export interface LinkHooks {
  /** The hello to send once open (JSON text). */
  hello: () => string;
  /** A rider's state (binary), a keep-alive's rider id, a JSON message. */
  state: (data: ArrayBuffer) => void;
  keep: (id: number) => void;
  message: (m: Record<string, unknown>) => void;
  /** The state changed; `text` says why in plain words (a refusal or a problem). */
  status: (state: LinkState, text: string) => void;
  /** The others' movement was paused (the tab hidden) or resumed. */
  feed: (on: boolean) => void;
}

/** What went over the socket, for the ?perf readout: counts since the page opened, and the ping's round trip (ms). */
export interface LinkStats {
  inMsgs: number;
  inBytes: number;
  outMsgs: number;
  outBytes: number;
  /** The last round trip and a smoothed one (ms; 0 until the first answer). */
  rtt: number;
  rttLast: number;
}

export class Link {
  private ws: WebSocket | null = null;
  private stateNow: LinkState = 'closed';
  /** Gave up for good (a refusal), or left on purpose. */
  private stopped = true;
  private code = '';
  private lastHeard = 0;
  private openedAt = 0;
  private everJoined = false;
  private tries = 0;
  private pingTimer = 0;
  private retryTimer = 0;
  private openTimer = 0;
  /** When the ping still unanswered went (performance.now ms; 0 none). */
  private pingAt = 0;
  /** Whether the lobby sends this connection the others' movement (each new connection starts with it on). */
  private feedOn = true;
  readonly stats: LinkStats = { inMsgs: 0, inBytes: 0, outMsgs: 0, outBytes: 0, rtt: 0, rttLast: 0 };
  private readonly hooks: LinkHooks;
  private readonly onVisible = (): void => {
    if (this.stopped) return;
    this.syncFeed();
    if (document.visibilityState !== 'visible') return;
    // Back from a hidden tab or a closed lid: a socket that went quiet is dead; rejoin now rather than after the next wait.
    if (!this.ws || performance.now() - this.lastHeard > CONFIG.mp.dead * 1000) this.reconnect(0);
  };

  constructor(hooks: LinkHooks) {
    this.hooks = hooks;
    // A tab shown again, a page Chrome froze in the background (or a lid) resuming, the network back.
    document.addEventListener('visibilitychange', this.onVisible);
    document.addEventListener('resume', this.onVisible);
    window.addEventListener('online', this.onVisible);
  }

  get state(): LinkState {
    return this.stateNow;
  }

  get lobby(): string {
    return this.code;
  }

  /** Joins the lobby with this code (leaving any other). */
  join(code: string): void {
    this.leave();
    this.code = code;
    this.stopped = false;
    this.everJoined = false;
    this.tries = 0;
    this.open();
  }

  /** Leaves on purpose: no rejoining. */
  leave(): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.drop(1000, 'left');
    this.set('closed', '');
  }

  /** The Worker welcomed us: the lobby is joined. */
  welcomed(): void {
    this.everJoined = true;
    this.tries = 0;
    this.set('joined', '');
    this.syncFeed();
  }

  sendBinary(data: Uint8Array<ArrayBuffer>): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.stateNow === 'joined') {
      this.ws.send(data);
      this.stats.outMsgs++;
      this.stats.outBytes += data.byteLength;
    }
  }

  sendText(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.stateNow === 'joined') {
      this.ws.send(text);
      this.stats.outMsgs++;
      this.stats.outBytes += text.length;
    }
  }

  /** Asks the lobby for the others' movement while the tab shows, and not while it's hidden (only once joined). */
  private syncFeed(): void {
    const want = document.visibilityState === 'visible';
    if (want === this.feedOn || this.stateNow !== 'joined') return;
    this.sendText(want ? '{"t":"feed","on":true}' : '{"t":"feed","on":false}');
    this.feedOn = want;
    this.hooks.feed(want);
  }

  dispose(): void {
    this.leave();
    document.removeEventListener('visibilitychange', this.onVisible);
    document.removeEventListener('resume', this.onVisible);
    window.removeEventListener('online', this.onVisible);
  }

  private open(): void {
    if (!BASE) {
      this.stop('Multiplayer has no server address in this build.');
      return;
    }
    if (!navigator.onLine) {
      this.set('retrying', "You're offline. Waiting for the network…");
      this.retryLater();
      return;
    }
    this.set(this.everJoined ? 'retrying' : 'connecting', this.everJoined ? 'Connection lost. Rejoining…' : '');
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/v1/mp/join?code=${encodeURIComponent(this.code)}${forceParam()}`);
    } catch {
      this.stop("Couldn't start a connection to multiplayer.");
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.openedAt = performance.now();
    this.lastHeard = this.openedAt;
    this.pingAt = 0;
    // A new connection gets the others' movement until it says otherwise (syncFeed once welcomed).
    if (!this.feedOn) {
      this.feedOn = true;
      this.hooks.feed(true);
    }
    let opened = false;
    clearTimeout(this.openTimer);
    this.openTimer = window.setTimeout(() => {
      if (opened || this.ws !== ws) return;
      // Neither open nor closed: a filter holding the connection. Say so, and keep trying.
      this.drop(1000, 'timeout');
      this.failed(1006);
    }, CONFIG.mp.connectTimeout * 1000);
    ws.onopen = () => {
      if (this.ws !== ws) return;
      opened = true;
      clearTimeout(this.openTimer);
      this.lastHeard = performance.now();
      ws.send(this.hooks.hello());
      clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.ping(), CONFIG.mp.ping * 1000);
    };
    ws.onmessage = (e: MessageEvent) => {
      if (this.ws !== ws) return;
      const now = performance.now();
      this.lastHeard = now;
      const data: unknown = e.data;
      this.stats.inMsgs++;
      if (data instanceof ArrayBuffer) {
        this.stats.inBytes += data.byteLength;
        this.hooks.state(data);
        return;
      }
      if (typeof data !== 'string') return;
      this.stats.inBytes += data.length;
      if (data === 'pong') {
        if (this.pingAt > 0) {
          const st = this.stats;
          st.rttLast = now - this.pingAt;
          st.rtt = st.rtt > 0 ? st.rtt + 0.25 * (st.rttLast - st.rtt) : st.rttLast;
          this.pingAt = 0;
        }
        return;
      }
      if (data.charCodeAt(0) === 107 /* k */) {
        this.hooks.keep(Number(data.slice(1)));
        return;
      }
      try {
        const m: unknown = JSON.parse(data);
        if (m && typeof m === 'object') this.hooks.message(m as Record<string, unknown>);
      } catch {
        // Not ours to read.
      }
    };
    ws.onclose = (e: CloseEvent) => {
      if (this.ws !== ws) return;
      this.ws = null;
      clearInterval(this.pingTimer);
      clearTimeout(this.openTimer);
      if (this.stopped) return;
      this.failed(opened ? e.code : e.code === 1000 ? 1006 : e.code);
    };
  }

  /** A connection ended (or never opened) with `code`: says why, and rejoins unless the Worker refused. */
  private failed(code: number): void {
    const said = closeText(code);
    if (said && code !== CLOSE.silent && code !== CLOSE.down) {
      this.stop(said);
      return;
    }
    if (!this.everJoined && this.tries >= 2) {
      // Never got in: a network that blocks it, most likely. Keep trying, slowly, and say so.
      this.set('retrying', navigator.onLine ? "Can't reach multiplayer. This network may block it. Still trying…" : "You're offline. Waiting for the network…");
    } else {
      this.set('retrying', said ?? (this.everJoined ? 'Connection lost. Rejoining…' : 'Connecting…'));
    }
    this.retryLater();
  }

  private ping(): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    // Measured from the ping still waiting, not from the last thing heard: a hidden tab's timer can fire a minute late, and
    // a long gap between pings is not a dead socket.
    if (this.pingAt > 0 && now - this.pingAt >= CONFIG.mp.dead * 1000) {
      if (this.lastHeard < this.pingAt) {
        // Nothing back since, not even the free pong: the socket is dead even if the browser hasn't noticed.
        this.drop(1000, 'dead');
        this.failed(1006);
        return;
      }
      // Other messages came but not the pong: ask again.
      this.pingAt = 0;
    }
    if (this.pingAt > 0) return;
    this.pingAt = now;
    ws.send('ping');
    this.stats.outMsgs++;
    this.stats.outBytes += 4;
  }

  private retryLater(): void {
    clearTimeout(this.retryTimer);
    if (this.stopped) return;
    const M = CONFIG.mp;
    // Up to a quarter more or less at random: a classroom whose Wi-Fi dropped doesn't knock all at once.
    const wait = Math.min(M.retryMax, M.retryFirst * 2 ** this.tries) * (0.75 + 0.5 * Math.random());
    this.tries++;
    this.retryTimer = window.setTimeout(() => {
      // A hidden tab waits for the tab to show (onVisible), rather than trying at a minute's pace.
      if (document.visibilityState === 'visible') this.open();
    }, wait * 1000);
  }

  private reconnect(wait: number): void {
    clearTimeout(this.retryTimer);
    this.drop(1000, 'rejoin');
    this.retryTimer = window.setTimeout(() => this.open(), wait);
  }

  private stop(text: string): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.drop(1000, 'stop');
    this.set('closed', text);
  }

  private drop(code: number, reason: string): void {
    const ws = this.ws;
    this.ws = null;
    clearInterval(this.pingTimer);
    clearTimeout(this.openTimer);
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    try {
      ws.close(code, reason);
    } catch {
      // Already closing.
    }
  }

  private set(state: LinkState, text: string): void {
    this.stateNow = state;
    this.hooks.status(state, text);
  }
}

/** Local play-tests only: ?mpforce=full or down asks the local Worker for that refusal. */
function forceParam(): string {
  const f = new URLSearchParams(window.location.search).get('mpforce');
  return f ? `&force=${encodeURIComponent(f)}` : '';
}

/** The lobby API (plain HTTPS): lists, details, making one. Rejects on any failure, with the status (0 when unreachable). */
export async function lobbyApi<T>(method: 'GET' | 'POST', path: string, params: Record<string, string>, body?: unknown): Promise<T> {
  if (!BASE) throw new LobbyError(0, '');
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const f = new URLSearchParams(window.location.search).get('mpforce');
  if (f) url.searchParams.set('force', f);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new LobbyError(res.status, typeof json.error === 'string' ? json.error : '');
    return json;
  } catch (err) {
    if (err instanceof LobbyError) throw err;
    throw new LobbyError(0, '');
  } finally {
    clearTimeout(timer);
  }
}

export class LobbyError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`lobby ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

/** Plain words for a lobby request that failed. */
export function lobbyErrorText(err: unknown): string {
  if (!(err instanceof LobbyError)) return "Couldn't reach multiplayer.";
  if (err.status === 0) return navigator.onLine ? "Can't reach multiplayer. This network may block it." : "You're offline.";
  if (err.status === 503 && err.code === 'full today') return 'Multiplayer is full today. Riding alone still works.';
  if (err.status === 503) return 'Multiplayer is down right now.';
  if (err.status === 429) return 'Too many tries from this network. Wait a minute.';
  if (err.status === 404) return 'No lobby has that code.';
  return "Multiplayer didn't take that.";
}
