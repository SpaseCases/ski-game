// Another rider over a bad connection, headless: a rider carving down at
// speed is sampled on uneven frames (as a Chromebook draws them), sent as the
// game's binary state messages over a simulated school Wi-Fi (latency,
// jitter, late spikes, delivered in order and in bursts as a WebSocket does),
// and drawn by the real RemoteTimeline at 60 fps. Prints how smooth the drawn
// rider is, before and after the 2026-12-11 changes (sampling corrected to
// the moment a sample was due; a short guess ahead past the newest sample),
// on the same seeded network.
//   node --experimental-strip-types tools/net/jitter.ts      (Node 22)
//   node tools/net/jitter.ts                                 (Node 24)
// The tools aren't part of the game build (tsconfig only covers src).

import { Quaternion, Vector3 } from 'three';
import { CONFIG } from '../../src/config.ts';
import { decodeState, encodeState, createSample, sampleFromPose } from '../../src/multiplayer/wire.ts';
import { RemoteTimeline, setClock } from '../../src/multiplayer/remote.ts';
import type { SkierPose } from '../../src/render/skierView.ts';

const MP = CONFIG.mp as { extrapolate: number; sampleRate: number; samplesPerMessage: number };

/** A seeded random (mulberry32), so both runs see the same network. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePose(): SkierPose {
  return {
    position: new Vector3(), velocity: new Vector3(), orient: new Quaternion(), yaw: 0, normal: new Vector3(0, 1, 0), lean: 0, crouch: 0, brake: 0,
    brakeSide: 0, polePhase: 1, grounded: true, center: new Vector3(), spinRate: 0, grab: 0, butter: 0, butterAmount: 0, landTime: 5, landDepth: 0,
    bailed: false, bailTime: 0, onRail: false, rail3d: false, sitting: false,
  } as unknown as SkierPose;
}

/** The true rider at time t (s): down the hill at 15 m/s, carving 6 m either side every 3 s. */
function truth(t: number, out: SkierPose): void {
  const w = (2 * Math.PI) / 3;
  out.position.set(6 * Math.sin(w * t), -0.3 * 15 * t, -15 * t);
  out.velocity.set(6 * w * Math.cos(w * t), -0.3 * 15, -15);
  out.center.copy(out.position);
  out.center.y += 1;
}

interface Net {
  name: string;
  /** One-way latency for a message (s). */
  delay: (r: () => number) => number;
}

const NETS: Net[] = [
  { name: 'home Wi-Fi (30 ms, ±10 ms)', delay: (r) => 0.03 + r() * 0.02 },
  { name: 'school Wi-Fi (60 ms, up to +120 ms)', delay: (r) => 0.06 + r() * r() * 0.12 },
  { name: 'bad school Wi-Fi (80 ms, +200 ms, a 400 ms stall 1 in 25)', delay: (r) => 0.08 + r() * r() * 0.2 + (r() < 0.04 ? 0.4 : 0) },
];

interface Result {
  rms: number;
  frozen: number;
  worstStep: number;
  delay: number;
}

/** Runs 60 s of riding through `net` and measures the drawn rider. */
function run(net: Net, fixed: boolean, seed: number): Result {
  MP.extrapolate = fixed ? 0.12 : 0;
  const r = rng(seed);
  const T = 60;
  // The sender's frames: about 30 fps with uneven times and a hitch now and then (a Low Chromebook).
  const sends: { at: number; data: ArrayBuffer }[] = [];
  const pose = makePose();
  const a = createSample();
  const b = createSample();
  let sampleClock = 0;
  let taken = 0;
  let seq = 0;
  for (let t = 0; t < T; ) {
    const dt = r() < 0.03 ? 0.08 + r() * 0.06 : 0.026 + r() * 0.016;
    t += dt;
    truth(t, pose);
    sampleClock += dt;
    if (sampleClock > 0.5) sampleClock = 1 / MP.sampleRate;
    while (sampleClock >= 1 / MP.sampleRate) {
      sampleClock -= 1 / MP.sampleRate;
      sampleFromPose(taken % 2 === 0 ? a : b, pose, fixed ? sampleClock : 0);
      taken++;
      if (taken % MP.samplesPerMessage !== 0) continue;
      const msg = encodeState(seq, a, b);
      seq = (seq + 1) & 0xffff;
      const copy = new ArrayBuffer(msg.byteLength);
      new Uint8Array(copy).set(msg);
      sends.push({ at: t, data: copy });
    }
  }
  // The network: in order (a WebSocket is), so a late message holds up the ones after it, which then come in a burst.
  let last = 0;
  const arrivals = sends.map((s) => {
    last = Math.max(last, s.at + net.delay(r));
    return { at: last, data: s.data };
  });
  // The receiver draws at 60 fps.
  const tl = new RemoteTimeline();
  const drawn = makePose();
  const inA = createSample();
  const inB = createSample();
  const real = makePose();
  let next = 0;
  let prev: Vector3 | null = null;
  let sq = 0;
  let n = 0;
  let frozen = 0;
  let worstStep = 0;
  let delaySum = 0;
  const dt = 1 / 60;
  for (let now = 0.5; now < T - 1; now += dt) {
    while (next < arrivals.length && arrivals[next]!.at <= now) {
      const head = decodeState(arrivals[next]!.data, inA, inB);
      tl.take(head & 0xffff, inA, inB, arrivals[next]!.at);
      next++;
    }
    setClock(now, dt);
    if (!tl.pose(drawn)) continue;
    tl.jumped = false;
    if (prev && now > 5) {
      // The drawn speed against the true speed at about the time drawn.
      truth(now - tl.delay, real);
      const step = drawn.position.distanceTo(prev);
      const speed = step / dt;
      const want = real.velocity.length();
      sq += (speed - want) ** 2;
      n++;
      if (speed < want * 0.2) frozen++;
      worstStep = Math.max(worstStep, step / (want * dt));
      delaySum += tl.delay;
    }
    prev = (prev ?? new Vector3()).copy(drawn.position);
  }
  return { rms: Math.sqrt(sq / n), frozen, worstStep, delay: (delaySum / n) * 1000 };
}

console.log('Another rider at 15 m/s, drawn at 60 fps for 55 s (3300 frames), sent from a ~30 fps sender with hitches.');
console.log('speed error: RMS of drawn speed minus true speed (m/s); frozen: frames drawn barely moving; worst: biggest frame step over a normal one; delay: mean drawn delay.\n');
for (const net of NETS) {
  for (const fixed of [false, true]) {
    const res = run(net, fixed, 7);
    console.log(
      `${fixed ? 'after ' : 'before'} ${net.name.padEnd(58)} speed error ${res.rms.toFixed(2).padStart(5)} m/s · frozen ${String(res.frozen).padStart(4)} · worst ${res.worstStep.toFixed(1).padStart(4)}× · delay ${res.delay.toFixed(0)} ms`,
    );
  }
}
