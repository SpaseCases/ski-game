import { addBackButton, board, setHints, type Screen } from '../ui/menus.ts';
import { CODE_FORMAT, lobbyTitleProblem, ROOM_MAX, TITLE_MAX, tidyTitle, type LobbyEntry } from '../online/mpRules.ts';

// Multiplayer's menus (milestone 27): a map's lobby list (the user's pick:
// the list comes first, every time), with a lobby to make (a title, open or
// private) and a code to type; and, from pause, the lobby you're in: who's
// riding, their best combo this visit and last trick, mute, and Leave.
// Milestone 33 (the user's picks): the same screen with no map is the
// Lobbies list of every open lobby on every map (from the title's Lobbies
// plank and pause), each row with its map, riders and ping; picking one
// loads its map and joins. Both refresh every 30 s or with Refresh; each of
// the first few lobbies' ping is timed with a light request; a full lobby
// stays listed, greyed and last.

export interface LobbyListHooks {
  /** A map's open lobbies, or with '' every map's (each with its map). */
  list(map: string): Promise<LobbyEntry[]>;
  mapName(id: string): string;
  /** How long a light request to a lobby takes (ms), or -1 if it failed. */
  ping(code: string): Promise<number>;
  /** The code of the lobby you're in, or ''. */
  current(): string;
  /** How many lobbies' pings are timed each refresh. */
  pings: number;
  create(map: string, title: string, open: boolean): Promise<string>;
  join(code: string): void;
  back(): void;
  /** Plain words for a failed request. */
  errorText(err: unknown): string;
  /** A suggested title for a new lobby. */
  suggestTitle(): string;
  every: number;
}

export class LobbyListScreen implements Screen {
  readonly el: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly status: HTMLElement;
  private readonly titleInput: HTMLInputElement;
  private readonly titleNote: HTMLElement;
  private readonly openButton: HTMLButtonElement;
  private readonly privateButton: HTMLButtonElement;
  private readonly createButton: HTMLButtonElement;
  private readonly codeInput: HTMLInputElement;
  private readonly make: HTMLElement;
  private readonly makeNote: HTMLElement;
  private readonly hooks: LobbyListHooks;
  /** A refresh's turn: answers from an older one are dropped. */
  private turn = 0;
  /** Pings timed this visit to the screen (ms, -1 failed), kept across the 30 s refreshes. */
  private readonly pinged = new Map<string, number>();
  /** Time pings on the next draw: on opening and on Refresh, not on the clock's refreshes (a whole class shares one address's request limit). */
  private pingNext = true;
  private map = '';
  private open = true;
  private timer = 0;
  private busy = false;
  private shown = false;

  constructor(hooks: LobbyListHooks) {
    this.hooks = hooks;
    const b = board('Lobbies', 'lobby-screen');
    this.el = b.el;
    this.sub = b.sub;
    this.sub.hidden = false;
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'board-back board-link lobby-refresh';
    refresh.textContent = 'Refresh';
    refresh.addEventListener('click', () => this.refreshNow());
    b.head.appendChild(refresh);
    addBackButton(b.head, hooks.back);

    this.rows = document.createElement('div');
    this.rows.className = 'lobby-rows';

    const make = document.createElement('div');
    make.className = 'lobby-make';
    this.make = make;
    const makeHead = document.createElement('h3');
    makeHead.className = 'lobby-head';
    makeHead.textContent = 'Make a lobby';
    const row = document.createElement('div');
    row.className = 'lobby-form';
    this.titleInput = document.createElement('input');
    this.titleInput.className = 'text-box lobby-title-input';
    this.titleInput.maxLength = TITLE_MAX;
    this.titleInput.placeholder = 'Lobby title';
    this.titleInput.setAttribute('aria-label', 'Lobby title');
    this.titleInput.addEventListener('input', () => (this.titleNote.textContent = ''));
    const seg = document.createElement('div');
    seg.className = 'lobby-seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Who can join');
    this.openButton = segButton('Open', () => this.setOpen(true));
    this.privateButton = segButton('Private', () => this.setOpen(false));
    seg.append(this.openButton, this.privateButton);
    this.createButton = document.createElement('button');
    this.createButton.type = 'button';
    this.createButton.className = 'plank plank-small lobby-go';
    this.createButton.textContent = 'Make it';
    this.createButton.addEventListener('click', () => void this.makeLobby());
    row.append(this.titleInput, seg, this.createButton);
    this.titleNote = document.createElement('p');
    this.titleNote.className = 'name-note';
    const openNote = document.createElement('p');
    openNote.className = 'name-note';
    openNote.textContent = 'Open lobbies are listed here for everyone. Private ones are joined only with their code.';
    make.append(makeHead, row, this.titleNote, openNote);
    // The Lobbies list (no map): how to make one instead.
    this.makeNote = document.createElement('p');
    this.makeNote.className = 'lobby-note lobby-make-note';
    this.makeNote.textContent = 'To make a lobby, turn on Ride with others in Map select and pick a map.';

    const code = document.createElement('div');
    code.className = 'lobby-make';
    const codeHead = document.createElement('h3');
    codeHead.className = 'lobby-head';
    codeHead.textContent = 'Join with a code';
    const codeRow = document.createElement('div');
    codeRow.className = 'lobby-form';
    this.codeInput = document.createElement('input');
    this.codeInput.className = 'text-box lobby-code-input';
    this.codeInput.maxLength = 4;
    this.codeInput.placeholder = 'ABCD';
    this.codeInput.autocapitalize = 'characters';
    this.codeInput.spellcheck = false;
    this.codeInput.setAttribute('aria-label', 'Lobby code');
    this.codeInput.addEventListener('input', () => (this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z]/g, '')));
    this.codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.joinCode();
    });
    this.titleInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void this.makeLobby();
    });
    const codeGo = document.createElement('button');
    codeGo.type = 'button';
    codeGo.className = 'plank plank-small lobby-go';
    codeGo.textContent = 'Join';
    codeGo.addEventListener('click', () => this.joinCode());
    codeRow.append(this.codeInput, codeGo);
    code.append(codeHead, codeRow);

    this.status = document.createElement('p');
    this.status.className = 'board-status';
    this.status.setAttribute('aria-live', 'polite');
    b.body.append(this.rows, make, this.makeNote, code, this.status);
    setHints(b.foot, [
      [['↑', '↓'], 'Choose'],
      [['Enter'], 'Join'],
      [['Esc'], 'Back'],
    ]);
    this.setOpen(true);
  }

  /** Before showing: which map's lobbies, by id and name; '' for every map's (the Lobbies list). */
  prepare(map: string, mapName: string): void {
    this.map = map;
    this.sub.textContent = map ? `${mapName}: pick a lobby, make one, or type a code.` : 'Every open lobby on every map. Pick one to load its map and join, or type a code.';
    this.make.hidden = !map;
    this.makeNote.hidden = map !== '';
    this.rows.replaceChildren(note('Looking for lobbies…'));
    this.say('');
  }

  enter(): HTMLElement | null {
    this.shown = true;
    this.busy = false;
    if (!this.titleInput.value) this.titleInput.value = this.hooks.suggestTitle();
    this.pinged.clear();
    this.pingNext = true;
    void this.refresh();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => void this.refresh(), this.hooks.every * 1000);
    return this.rows.querySelector<HTMLElement>('button') ?? (this.map ? this.titleInput : this.codeInput);
  }

  leave(): void {
    this.shown = false;
    clearInterval(this.timer);
  }

  /** What's happening (joining, a refusal), under the list. */
  say(text: string): void {
    this.status.textContent = text;
  }

  /** Joining finished one way or the other: the buttons work again. */
  done(): void {
    this.busy = false;
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.openButton.setAttribute('aria-pressed', String(open));
    this.privateButton.setAttribute('aria-pressed', String(!open));
  }

  /** The Refresh button: now, and the 30 s clock starts again. */
  private refreshNow(): void {
    if (!this.shown) return;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => void this.refresh(), this.hooks.every * 1000);
    this.pingNext = true;
    void this.refresh();
  }

  private async refresh(): Promise<void> {
    const map = this.map;
    const turn = ++this.turn;
    try {
      const lobbies = await this.hooks.list(map);
      if (!this.shown || map !== this.map || turn !== this.turn) return;
      this.draw(lobbies);
    } catch (err) {
      if (!this.shown || map !== this.map || turn !== this.turn) return;
      this.rows.replaceChildren(note(this.hooks.errorText(err)));
    }
  }

  private draw(lobbies: LobbyEntry[]): void {
    const focusedCode = (document.activeElement as HTMLElement | null)?.dataset?.code;
    const every = this.map === '';
    if (lobbies.length === 0) {
      this.rows.replaceChildren(note(every ? 'No open lobbies right now. Make one from Map select with Ride with others on.' : 'No open lobbies on this map yet. Make one below.'));
      return;
    }
    // Full ones last (each half keeps the Worker's order: the fullest first).
    const isFull = (l: LobbyEntry): boolean => l.riders >= (l.max || ROOM_MAX);
    const sorted = [...lobbies.filter((l) => !isFull(l)), ...lobbies.filter(isFull)];
    const here = this.hooks.current();
    const pings: { code: string; el: HTMLElement }[] = [];
    const buttons = sorted.map((l) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'plank lobby-row';
      b.dataset.code = l.code;
      const full = isFull(l);
      const yours = l.code === here;
      const max = l.max || ROOM_MAX;
      const title = document.createElement('span');
      title.className = 'lobby-row-title';
      title.textContent = l.title;
      b.appendChild(title);
      const mapName = every && l.map ? this.hooks.mapName(l.map) : '';
      if (mapName) {
        const where = document.createElement('span');
        where.className = 'lobby-row-map';
        where.textContent = mapName;
        b.appendChild(where);
      }
      const count = document.createElement('span');
      count.className = 'lobby-row-count';
      count.textContent = full ? 'Full' : yours ? `You're here · ${l.riders} / ${max}` : `${l.riders} / ${max}`;
      const ping = document.createElement('span');
      ping.className = 'lobby-row-ping';
      ping.textContent = '';
      b.append(count, ping);
      const known = this.pinged.get(l.code);
      if (known !== undefined) showPing(ping, known);
      else if (!full && !yours && this.pingNext && pings.length < this.hooks.pings) {
        ping.textContent = '… ms';
        pings.push({ code: l.code, el: ping });
      }
      b.setAttribute('aria-label', `${l.title}${mapName ? `, on ${mapName}` : ''}, ${full ? 'full, ' : ''}${l.riders} of ${max} riders${yours ? ", you're in it" : ''}`);
      if (full || yours) b.setAttribute('aria-disabled', 'true');
      if (full) b.classList.add('is-full');
      b.addEventListener('click', () => {
        if (!full && !yours) this.join(l.code);
      });
      return b;
    });
    this.rows.replaceChildren(...buttons);
    if (focusedCode) buttons.find((b) => b.dataset.code === focusedCode)?.focus();
    // Each lobby's own ping (the user's pick), timed after the list is up, at once for the first few.
    this.pingNext = false;
    const turn = this.turn;
    for (const p of pings) {
      void this.hooks.ping(p.code).then((ms) => {
        if (!this.shown) return;
        this.pinged.set(p.code, ms);
        if (turn === this.turn) showPing(p.el, ms);
      });
    }
  }

  private async makeLobby(): Promise<void> {
    if (this.busy) return;
    const title = tidyTitle(this.titleInput.value);
    const problem = lobbyTitleProblem(title);
    if (problem) {
      this.titleNote.textContent = problem;
      this.titleInput.focus();
      return;
    }
    this.busy = true;
    this.say('Making the lobby…');
    try {
      const code = await this.hooks.create(this.map, title, this.open);
      this.join(code, true);
    } catch (err) {
      this.busy = false;
      this.say(this.hooks.errorText(err));
    }
  }

  private joinCode(): void {
    const code = this.codeInput.value.trim().toUpperCase();
    if (!CODE_FORMAT.test(code)) {
      this.say('A code is four letters.');
      this.codeInput.focus();
      return;
    }
    this.join(code);
  }

  private join(code: string, made = false): void {
    if (this.busy && !made) return;
    this.busy = true;
    this.say(`Joining ${code}…`);
    this.hooks.join(code);
  }
}

export interface RoomRider {
  id: number;
  name: string;
  best: number;
  trick: string;
  muted: boolean;
  away: boolean;
  you: boolean;
}

export interface RoomHooks {
  info(): { title: string; code: string; open: boolean; riders: RoomRider[] } | null;
  mute(id: number, muted: boolean): void;
  leave(): void;
  back(): void;
  /** The snowball tip (milestone 34): which key throws one. */
  tip(): string;
}

/** The lobby you're in, from pause. */
export class RoomScreen implements Screen {
  readonly el: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly hooks: RoomHooks;
  private shown = false;

  constructor(hooks: RoomHooks) {
    this.hooks = hooks;
    const b = board('Lobby', 'lobby-screen');
    this.el = b.el;
    this.sub = b.sub;
    this.sub.hidden = false;
    addBackButton(b.head, hooks.back);
    this.rows = document.createElement('div');
    this.rows.className = 'lobby-riders';
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'plank lobby-leave';
    leave.textContent = 'Leave the lobby';
    leave.addEventListener('click', hooks.leave);
    this.tip = document.createElement('p');
    this.tip.className = 'lobby-tip';
    b.body.append(this.rows, this.tip, leave);
    setHints(b.foot, [
      [['↑', '↓'], 'Choose'],
      [['Enter'], 'Mute or unmute'],
      [['Esc'], 'Back'],
    ]);
  }

  enter(): HTMLElement | null {
    this.shown = true;
    this.update();
    return this.rows.querySelector<HTMLElement>('button') ?? this.el.querySelector<HTMLElement>('.lobby-leave');
  }

  leave(): void {
    this.shown = false;
  }

  /** Redraws the list (someone joined, left or banked a combo), keeping the focus. */
  update(): void {
    if (!this.shown) return;
    const info = this.hooks.info();
    if (!info) {
      this.sub.textContent = 'Not in a lobby.';
      this.rows.replaceChildren();
      return;
    }
    this.sub.textContent = `${info.title} · code ${info.code} · ${info.open ? 'open' : 'private: share the code'}`;
    this.tip.textContent = this.hooks.tip();
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.rider;
    const rows = info.riders.map((r) => {
      const row = document.createElement('div');
      row.className = 'lobby-rider';
      const name = document.createElement('span');
      name.className = 'lobby-rider-name';
      name.textContent = r.you ? `${r.name} (you)` : r.away ? `${r.name} (away)` : r.name;
      const best = document.createElement('span');
      best.className = 'lobby-rider-best';
      best.textContent = r.best > 0 ? r.best.toLocaleString('en-US') : '–';
      const trick = document.createElement('span');
      trick.className = 'lobby-rider-trick';
      trick.textContent = r.trick;
      row.append(name, best, trick);
      if (!r.you) {
        const mute = document.createElement('button');
        mute.type = 'button';
        mute.className = 'board-back lobby-mute';
        mute.dataset.rider = String(r.id);
        mute.textContent = r.muted ? 'Unmute' : 'Mute';
        mute.setAttribute('aria-label', `${r.muted ? 'Unmute' : 'Mute'} ${r.name}'s chat`);
        mute.addEventListener('click', () => {
          this.hooks.mute(r.id, !r.muted);
          this.update();
        });
        row.appendChild(mute);
      }
      return row;
    });
    const head = document.createElement('div');
    head.className = 'lobby-rider lobby-rider-head';
    head.innerHTML = '<span>Rider</span><span>Best combo</span><span>Last trick</span>';
    this.rows.replaceChildren(head, ...rows);
    if (focused) this.rows.querySelector<HTMLElement>(`[data-rider="${focused}"]`)?.focus();
  }
}

function segButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'segment';
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

/** A lobby's ping as shown: the round trip in ms, a dash if it failed, amber over 250 ms. */
function showPing(el: HTMLElement, ms: number): void {
  el.textContent = ms < 0 ? '– ms' : `${Math.round(ms)} ms`;
  el.classList.toggle('is-slow', ms > 250);
}

function note(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'lobby-note';
  p.textContent = text;
  return p;
}
