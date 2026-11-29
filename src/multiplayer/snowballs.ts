import { IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Scene } from 'three';
import { CONFIG } from '../config.ts';
import type { Heightfield } from '../maps/types.ts';
import type { SkierPose } from '../render/skierView.ts';
import { heightAt } from '../sim/terrain.ts';

// Snowballs (milestone 34): a key throws one at the nearest rider ahead.
// Every game flies each ball itself, from the thrower as it draws them,
// aimed where the target is heading (their velocity times the flight).
// Only the target's own game decides a hit: its ball is aimed at where that
// rider really is, and hits if it passes through their body; turning,
// stopping or jumping during the flight dodges it. Elsewhere a ball that
// reaches its target's drawn body just bursts there (a look, not a hit);
// the hit itself comes from the target's report. One InstancedMesh draws
// them all; nothing here allocates per frame.

/** Balls in the air at once (a full lobby throwing every 2 s, each flying under 2 s, needs about 16). */
const MAX = 24;

class Ball {
  active = false;
  /** Who threw it and at whom (rider ids in the lobby; target 0: nobody). */
  thrower = 0;
  target = 0;
  /** Aimed at this game's rider: this game decides the hit. */
  mine = false;
  /** Burst on its target's drawn body (a look; the report may follow). */
  burst = false;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  age = 0;
  /** Trail flakes owed (fractions carried from frame to frame). */
  shed = 0;
  /** When it reaches the point it was aimed at (s), and when it's given up on. */
  arrive = 0;
  end = 0;
}

export interface BallEvents {
  /** This rider was hit by `thrower`'s ball at `at` (this game decided it). */
  hitMe(thrower: number, at: Vector3): void;
  /** A ball burst at `at` (on a rider, or on the snow). */
  splat(at: Vector3, onRider: boolean): void;
  /** A flake shed at `at` behind a ball moving at `vel` (CONFIG.mp.snowball.trail.rate a second). */
  trail(at: Vector3, vel: Vector3): void;
}

const m4 = new Matrix4();
const q = new Quaternion();
const scale = new Vector3(1, 1, 1);
const prev = new Vector3();
const point = new Vector3();
const aim = new Vector3();

export class Snowballs {
  private readonly balls: Ball[] = [];
  private readonly mesh: InstancedMesh;
  private readonly events: BallEvents;

  constructor(scene: Scene, events: BallEvents) {
    this.events = events;
    for (let i = 0; i < MAX; i++) this.balls.push(new Ball());
    const S = CONFIG.mp.snowball;
    this.mesh = new InstancedMesh(new IcosahedronGeometry(S.radius, 1), new MeshLambertMaterial({ color: S.color, flatShading: true }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /**
   * The hand a rider throws from: over their feet and a little ahead, into `out`.
   */
  static hand(pose: SkierPose, out: Vector3): Vector3 {
    const S = CONFIG.mp.snowball;
    return out.set(pose.position.x - Math.sin(pose.yaw) * S.handAhead, pose.position.y + S.handHeight, pose.position.z - Math.cos(pose.yaw) * S.handAhead);
  }

  /**
   * A ball from `from` at `target` (a rider's feet) moving at `velocity`:
   * aimed where they'll be when it gets there, at their middle.
   */
  throwAt(thrower: number, targetId: number, mine: boolean, from: Vector3, target: Vector3, velocity: Vector3): void {
    const S = CONFIG.mp.snowball;
    // Where they'll be: twice round (the flight's time depends on the distance).
    let t = 0;
    for (let i = 0; i < 2; i++) {
      aim.copy(target).addScaledVector(velocity, t);
      aim.y += S.aimHeight;
      t = Math.min(S.maxFlight, aim.distanceTo(from) / S.speed);
    }
    const b = this.free();
    b.thrower = thrower;
    b.target = targetId;
    b.mine = mine;
    b.pos.copy(from);
    const T = Math.max(0.05, t);
    // Straight to the aim point at `speed`, lifted so gravity brings it down onto it.
    b.vel.subVectors(aim, from).divideScalar(T);
    b.vel.y += 0.5 * S.gravity * T;
    b.age = 0;
    b.arrive = T;
    b.end = T + S.after;
  }

  /** A ball thrown at nobody: along (x, z) flat, a little up. */
  throwAhead(thrower: number, from: Vector3, x: number, z: number): void {
    const S = CONFIG.mp.snowball;
    const flat = Math.hypot(x, z) || 1;
    const b = this.free();
    b.thrower = thrower;
    b.target = 0;
    b.mine = false;
    b.pos.copy(from);
    b.vel.set((x / flat) * S.speed, S.speed * S.aheadUp, (z / flat) * S.speed);
    b.age = 0;
    b.arrive = S.maxFlight;
    b.end = S.maxFlight + S.after;
  }

  /**
   * The target said they were hit by `thrower`: that ball goes if it's still
   * flying. True if it had already burst on them here (no second burst).
   */
  confirm(thrower: number, target: number): boolean {
    for (const b of this.balls) {
      if (b.thrower !== thrower || b.target !== target) continue;
      if (b.active) {
        b.active = false;
        return false;
      }
      if (b.burst) {
        b.burst = false;
        return true;
      }
    }
    return false;
  }

  /** Drops the balls aimed at this rider (a menu opened: no hit while the game waits). */
  dropMine(): void {
    for (const b of this.balls) if (b.mine) b.active = false;
  }

  clear(): void {
    for (const b of this.balls) b.active = false;
    this.mesh.count = 0;
  }

  /**
   * Flies every ball `dt` s. `me` is this rider's drawn pose (the one hits are
   * decided on), `drawn(id)` another rider's drawn pose or null. Hidden while `show` is false.
   */
  frame(dt: number, hf: Heightfield | null, me: SkierPose | null, drawn: (id: number) => SkierPose | null, show: boolean): void {
    const S = CONFIG.mp.snowball;
    const steps = S.checks;
    let n = 0;
    for (const b of this.balls) {
      if (!b.active) continue;
      prev.copy(b.pos);
      b.vel.y -= S.gravity * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.age += dt;
      // Through a body between last frame and this one (checked at a few points, so a fast ball can't skip over one).
      const body = b.mine ? me : b.target > 0 ? drawn(b.target) : null;
      if (body && !body.bailed) {
        let hit = false;
        for (let k = 1; k <= steps && !hit; k++) {
          point.lerpVectors(prev, b.pos, k / steps);
          const dx = point.x - body.position.x;
          const dz = point.z - body.position.z;
          const dy = point.y - body.position.y;
          hit = dx * dx + dz * dz < S.hitRadius * S.hitRadius && dy > -S.radius && dy < S.hitHeight;
        }
        if (hit) {
          b.active = false;
          b.burst = !b.mine;
          if (b.mine) this.events.hitMe(b.thrower, point);
          else this.events.splat(point, true);
          continue;
        }
      }
      if (hf && b.pos.y < heightAt(hf, b.pos.x, b.pos.z)) {
        b.active = false;
        b.pos.y = heightAt(hf, b.pos.x, b.pos.z);
        this.events.splat(b.pos, false);
        continue;
      }
      if (b.age > b.end) {
        b.active = false;
        continue;
      }
      if (!show) continue;
      this.mesh.setMatrixAt(n++, m4.compose(b.pos, q, scale));
      // The trail: flakes along this frame's flight.
      if (b.age > S.trail.from) b.shed += S.trail.rate * dt;
      while (b.shed >= 1) {
        b.shed -= 1;
        point.lerpVectors(prev, b.pos, Math.random());
        this.events.trail(point, b.vel);
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** How many are flying (for play-tests). */
  get flying(): number {
    let n = 0;
    for (const b of this.balls) if (b.active) n++;
    return n;
  }

  private free(): Ball {
    let oldest: Ball = this.balls[0]!;
    let pick: Ball | null = null;
    for (const b of this.balls) {
      if (!b.active) {
        pick = b;
        break;
      }
      if (b.age > oldest.age) oldest = b;
    }
    pick ??= oldest;
    pick.active = true;
    pick.burst = false;
    pick.shed = 0;
    return pick;
  }
}
