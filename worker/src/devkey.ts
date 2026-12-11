import { DurableObject } from 'cloudflare:workers';
import { nameProblem, nameSkeleton, tidyName } from '../../src/core/playerName.ts';
import { DEV_CODE_MAX } from '../../src/online/limits.ts';
import { Refused, type RateLimit } from './http.ts';

// The developer's code (2026-12-08: the developer can change it from the
// game). One Durable Object, `dev`, holds the code the developer last set, as
// a salted PBKDF2 hash; until one is set, the DEV_CODE secret is the code.
// Once set, the stored code is the only one taken (the old secret stops
// working), so changing it really locks out an old code. A Durable Object
// rather than Firestore: every check (the marketplace's removals, the
// leaderboards' removals, a lobby's hello) reads it, and a change is seen by
// all of them at once.
//
// The developer's name (2026-12-11): board names are nobody's, so anyone
// could type the developer's and post, save a look, share or ride under it.
// Now the code claims it: each time the game checks the code it sends the
// board name, and the right code stores that name's skeleton (playerName.ts
// nameSkeleton, so look-alikes count) here. From then on the Worker refuses
// that name, or any name that reads the same, unless the code comes with it
// (`nameOk`, and a lobby's hello). Until the developer's game has checked the
// code once after the deploy, no name is reserved.
//
// Lost the new code? Delete the stored one and the DEV_CODE secret is the code
// again: `npx wrangler secret put DEV_RESET` with any value, redeploy, open
// /v1/dev/reset?set=live&key=<that value> once, then `npx wrangler secret
// delete DEV_RESET` and redeploy (worker/README.md).

export interface DevKeyEnv {
  /** The first code (a secret: `npx wrangler secret put DEV_CODE`; locally worker/.dev.vars). */
  DEV_CODE?: string;
  /** The changed code's keeper (wrangler.jsonc durable_objects). */
  DEVKEY: DurableObjectNamespace<DevKey>;
  /** Tries of the code per address a minute. */
  DEV?: RateLimit;
}

/** PBKDF2's rounds (Workers take at most 100,000). */
const ROUNDS = 100_000;

interface Saved {
  /** Hex: 16 random bytes, and the code's PBKDF2-SHA-256 over them. */
  salt: string;
  hash: string;
  /** When it was set (ms since 1970). */
  at: number;
}

export class DevKey extends DurableObject<DevKeyEnv> {
  /** The stored code as read (null: none set, the secret is the code), undefined until read. */
  private saved: Saved | null | undefined;
  /** The reserved name's skeleton as read (null: none yet), undefined until read. */
  private reserved: string | null | undefined;

  private async load(): Promise<Saved | null> {
    if (this.saved === undefined) this.saved = (await this.ctx.storage.get<Saved>('key')) ?? null;
    return this.saved;
  }

  /** Whether `code` is the developer's: the stored one, or the DEV_CODE secret while none is stored. */
  async check(code: string): Promise<boolean> {
    const saved = await this.load();
    if (saved) return same(await pbkdf2(code, saved.salt), hexBytes(saved.hash));
    const secret = this.env.DEV_CODE;
    if (!secret) return false;
    const [a, b] = await Promise.all([sha256(secret), sha256(code)]);
    return same(a, b);
  }

  /** Sets `next` as the code if `code` is the current one; false (and nothing changed) if it isn't. */
  async change(code: string, next: string): Promise<boolean> {
    if (!(await this.check(code))) return false;
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const saved: Saved = { salt, hash: toHex(await pbkdf2(next, salt)), at: Date.now() };
    await this.ctx.storage.put('key', saved);
    this.saved = saved;
    return true;
  }

  /** Reserves `name` (its skeleton) for the developer if `code` is theirs; answers whether it was. */
  async claim(code: string, name: string): Promise<boolean> {
    if (!(await this.check(code))) return false;
    const skel = nameSkeleton(name);
    if (skel && skel !== (await this.reservedName())) {
      await this.ctx.storage.put('name', skel);
      this.reserved = skel;
    }
    return true;
  }

  /** The reserved name's skeleton, or null while none is. */
  async reservedName(): Promise<string | null> {
    if (this.reserved === undefined) this.reserved = (await this.ctx.storage.get<string>('name')) ?? null;
    return this.reserved;
  }

  /** Forgets the stored code: the DEV_CODE secret is the code again. */
  async reset(): Promise<void> {
    await this.ctx.storage.delete('key');
    this.saved = null;
  }
}

/** How long a Worker copy trusts the reserved name it read (ms): a claim is seen everywhere within this. */
const RESERVED_MS = 60_000;
let reservedRead: { skel: string | null; at: number; of: unknown } | null = null;

/** Whether `name` reads the same as the developer's reserved name. */
export async function isReserved(env: Pick<DevKeyEnv, 'DEVKEY'>, name: string): Promise<boolean> {
  const now = Date.now();
  if (!reservedRead || reservedRead.of !== env.DEVKEY || now - reservedRead.at > RESERVED_MS) {
    reservedRead = { skel: await env.DEVKEY.getByName('dev').reservedName(), at: now, of: env.DEVKEY };
  }
  return reservedRead.skel !== null && reservedRead.skel === nameSkeleton(name);
}

/** Refuses (403 "reserved") when `name` is the developer's and `code` isn't theirs; the code's tries count against the DEV limit. */
export async function nameOk(env: DevKeyEnv, name: string, code: unknown, who: string): Promise<void> {
  if (!(await isReserved(env, name))) return;
  if (typeof code !== 'string' || code.length === 0) throw new Refused(403, 'reserved');
  if (env.DEV && !(await env.DEV.limit({ key: who })).success) throw new Refused(429, 'slow down');
  if (!(await devCodeOk(env, code))) throw new Refused(403, 'reserved');
}

/** Checks the code (rate limited) and, with a board name, reserves it for the developer. */
export async function checkAndClaim(env: DevKeyEnv, code: unknown, name: unknown, who: string): Promise<void> {
  if (env.DEV && !(await env.DEV.limit({ key: who })).success) throw new Refused(429, 'slow down');
  if (typeof code !== 'string' || code.length === 0 || code.length > DEV_CODE_MAX) throw new Refused(403, 'code');
  const key = env.DEVKEY.getByName('dev');
  if (typeof name === 'string' && tidyName(name) === name && nameProblem(name) === null) {
    if (!(await key.claim(code, name))) throw new Refused(403, 'code');
    reservedRead = null;
    return;
  }
  if (!(await key.check(code))) throw new Refused(403, 'code');
}

/** Whether `code` is the developer's (no rate limit here: callers limit). */
export async function devCodeOk(env: Pick<DevKeyEnv, 'DEVKEY'>, code: unknown): Promise<boolean> {
  if (typeof code !== 'string' || code.length === 0 || code.length > DEV_CODE_MAX) return false;
  return env.DEVKEY.getByName('dev').check(code);
}

/** Refuses unless `code` is the developer's, a few tries a minute per address. */
export async function needCode(env: DevKeyEnv, code: unknown, who: string): Promise<void> {
  if (env.DEV && !(await env.DEV.limit({ key: who })).success) throw new Refused(429, 'slow down');
  if (!(await devCodeOk(env, code))) throw new Refused(403, 'code');
}

/** Changes the developer's code: `code` must be the current one, `next` 1 to DEV_CODE_MAX characters with no spaces at the ends. */
export async function changeCode(env: DevKeyEnv, code: unknown, next: unknown, who: string): Promise<void> {
  if (env.DEV && !(await env.DEV.limit({ key: who })).success) throw new Refused(429, 'slow down');
  if (typeof next !== 'string' || next.trim() !== next || next.length === 0 || next.length > DEV_CODE_MAX) throw new Refused(400, 'next');
  if (typeof code !== 'string' || code.length === 0 || code.length > DEV_CODE_MAX) throw new Refused(403, 'code');
  if (!(await env.DEVKEY.getByName('dev').change(code, next))) throw new Refused(403, 'code');
}

async function pbkdf2(code: string, saltHex: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexBytes(saltHex), iterations: ROUNDS }, key, 256);
  return new Uint8Array(bits);
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

/** Equal bytes, compared in constant time. */
function same(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function hexBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
