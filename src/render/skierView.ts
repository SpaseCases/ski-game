import {
  BufferAttribute,
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { CONFIG } from '../config.ts';
import type { Heightfield } from '../maps/types.ts';
import { wrapAngle, type SkierState } from '../sim/skier.ts';
import { groundAt } from '../sim/terrain.ts';
import { TUNING } from '../sim/tuning.ts';
import { addPoseDelta, createPoseBuffer, setPose, type PoseBuffer } from './poseBlend.ts';
import { CHAIR, CROUCH, GRABS, NOSE_PRESS, STANCE, STANCE_HALF_WIDTH, TAIL_PRESS, TUCK, TUMBLE, TUMBLE_CENTER } from './skierPoses.ts';
import {
  BOARD_CHAIR,
  BOARD_CROUCH,
  BOARD_GRABS,
  BOARD_NOSE_PRESS,
  BOARD_SLAM_HEEL,
  BOARD_SLAM_TOE,
  BOARD_STANCE,
  BOARD_TAIL_PRESS,
  BOARD_TUCK,
  BOARD_TUMBLE,
  BOARD_TUMBLE_CENTER,
  PUSH_BACK,
  PUSH_FOOT,
} from './boardPoses.ts';
import { DEFAULT_OUTFIT, type Outfit } from '../core/outfit.ts';
import { SkierRig } from './skierRig.ts';
import { drawnHeightAt } from './terrainMesh.ts';

/** Skier state blended between the last two simulation steps, for drawing. */
export interface SkierPose {
  position: Vector3;
  velocity: Vector3;
  normal: Vector3;
  yaw: number;
  lean: number;
  crouch: number;
  brake: number;
  brakeSide: number;
  polePhase: number;
  grounded: boolean;
  /** Body orientation from the sim (used in the air and in a crash). */
  orient: Quaternion;
  /** Center of mass, or the middle of the tumbling body in a crash. */
  center: Vector3;
  /** Rotation speed in the air (rad/s). */
  spinRate: number;
  grab: number;
  /** Butter: 1 on the tips, -1 on the tails, 0 neither; how far into the press (0..1). */
  butter: number;
  butterAmount: number;
  landTime: number;
  landDepth: number;
  bailed: boolean;
  bailTime: number;
  /** Sliding a rail or box. */
  onRail: boolean;
  /** Sliding a 3D rail (a loop or a corkscrew): `normal` is its up, which can point any way, and the body follows `orient`. */
  rail3d: boolean;
  /** Sitting on a chairlift's chair (milestone 17): off the snow, though `grounded`. */
  sitting: boolean;
}

export function createSkierPose(): SkierPose {
  return {
    position: new Vector3(),
    velocity: new Vector3(),
    normal: new Vector3(0, 1, 0),
    yaw: 0,
    lean: 0,
    crouch: 0,
    brake: 0,
    brakeSide: -1,
    polePhase: 1,
    grounded: true,
    orient: new Quaternion(),
    center: new Vector3(),
    spinRate: 0,
    grab: -1,
    butter: 0,
    butterAmount: 0,
    landTime: Infinity,
    landDepth: 0,
    bailed: false,
    bailTime: 0,
    onRail: false,
    rail3d: false,
    sitting: false,
  };
}

export function interpolateSkier(out: SkierPose, prev: SkierState, curr: SkierState, alpha: number): void {
  out.position.lerpVectors(prev.position, curr.position, alpha);
  out.velocity.lerpVectors(prev.velocity, curr.velocity, alpha);
  // The heading and normal on the snow only blend between two steps on the
  // snow. In the air the sim leaves them as they were at takeoff, so across
  // a landing (a 180 lands switch) blending would aim the skis halfway
  // between the takeoff and landing headings for a frame, and the view's
  // ease out of the air would take that as the starting point.
  const onSnow = prev.grounded && curr.grounded;
  if (onSnow) out.normal.lerpVectors(prev.normal, curr.normal, alpha).normalize();
  else out.normal.copy(curr.normal);
  out.yaw = onSnow ? prev.yaw + wrapAngle(curr.yaw - prev.yaw) * alpha : curr.yaw;
  out.lean = prev.lean + (curr.lean - prev.lean) * alpha;
  out.crouch = prev.crouch + (curr.crouch - prev.crouch) * alpha;
  out.brake = prev.brake + (curr.brake - prev.brake) * alpha;
  out.brakeSide = curr.brakeSide;
  out.polePhase = curr.polePhase;
  out.grounded = curr.grounded;
  out.orient.slerpQuaternions(prev.orient, curr.orient, alpha);
  out.center.lerpVectors(prev.center, curr.center, alpha);
  out.spinRate = curr.grounded ? 0 : curr.spin.length();
  out.grab = curr.grab;
  out.butter = curr.butter !== 0 ? curr.butter : prev.butter;
  out.butterAmount = prev.butterAmount + (curr.butterAmount - prev.butterAmount) * alpha;
  out.landTime = curr.landTime;
  out.landDepth = curr.landDepth;
  out.bailed = curr.bailed;
  out.bailTime = curr.bailTime;
  out.onRail = curr.rail >= 0;
  out.rail3d = curr.rail3d;
  out.sitting = curr.lift >= 0 && curr.liftChair >= 0;
}

const UP = new Vector3(0, 1, 0);
const IDENTITY = new Quaternion();
const SHADOW_OPACITY = 0.45;

// Pole directions (from the hand) at the plant and at the end of the push,
// for the left hand; the right hand mirrors X.
const POLE_PLANTED: readonly [number, number, number] = [-0.1, -0.94, 0.32];
const POLE_PUSHED: readonly [number, number, number] = [-0.2, -0.42, 0.88];
// Where the elbows point while pushing: back and out. It never lines up with
// the arm anywhere in the stroke, so the elbows can't flip round it.
const ELBOW_PUSH: readonly [number, number, number] = [-0.7, 0.1, 0.7];
/** How far out (m) the hands go to plant: a tuck's fists swing out wide of the legs. */
const HAND_WIDE = 0.36;

/**
 * Draws the skier and its blob shadow from interpolated sim state.
 *   root (on the snow, tilted to the slope, turned to the ski heading)
 *   └ swing (hockey-stop yaw) └ lean (roll into the turn) └ stance └ rig
 * The stance group does nothing on skis. On a snowboard (milestone 22,
 * setRide) the sim's heading is the board's, and the stance group turns
 * the rig a quarter turn so the rider stands across it (facing the board's
 * right, riding regular), mirrored for goofy; the board's poses
 * (render/boardPoses.ts) are written for regular in the rig's own space.
 */
export class SkierView {
  /** The posed model; its root sits inside this view's groups. */
  readonly rig: SkierRig;
  private readonly root = new Group();
  private readonly swing = new Group();
  private readonly lean = new Group();
  private readonly stance = new Group();
  private readonly pose: PoseBuffer = createPoseBuffer();
  /** On a snowboard (milestone 22), and goofy (the right foot forward). */
  private board = false;
  private goofy = false;
  /** A board's crash: which slam starts it (1 toe side, -1 heel side), and how far the head has turned to look back over the rear shoulder riding fakie. */
  private slamSide = -1;
  private wasBailed = false;
  private fakieLook = 0;
  private readonly shadow: Mesh;
  private readonly shadowMaterial: MeshBasicMaterial;
  private readonly tilt = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly target = new Quaternion();
  /**
   * Leftover rotation from the moment the body switched between riding, flying
   * and crashing; it eases out so the switch never pops.
   */
  private readonly offset = new Quaternion();
  private mode: 0 | 1 | 2 = 0;
  private readonly groundNormal = new Vector3();
  /** Blend weights, eased over time: air pose, each grab, the crash tumble. */
  private airWeight = 0;
  private readonly grabWeights = new Float32Array(GRABS.length);
  private bailWeight = 0;
  private railWeight = 0;
  /** Sitting on a chairlift's chair (milestone 17). */
  private sitWeight = 0;
  /** Butter presses: on the tips, on the tails. */
  private noseWeight = 0;
  private tailWeight = 0;
  /** The snow the skier is on; swapped when another map loads. */
  hf: Heightfield;
  /**
   * Without poles, the leg the current push skates off: -1 left, 1 right,
   * 0 when not pushing (or carrying poles). Snow effects kick spray off it.
   */
  skateSide = 0;
  /** The leg the last push skated off, and the push phase last frame (a drop is a new push). */
  private skateLeg = -1;
  private lastPolePhase = 1;
  /** How far the arms have dropped from holding poles to hanging loose: up while skating, back down once it stops. */
  private skateArms = 0;
  /** How solid the rider is drawn (setFade). */
  private fadeBy = 1;

  constructor(scene: Scene, hf: Heightfield, outfit: Outfit = DEFAULT_OUTFIT) {
    this.hf = hf;
    this.rig = new SkierRig(outfit);
    this.root.add(this.swing);
    this.swing.add(this.lean);
    this.lean.add(this.stance);
    this.stance.add(this.rig.root);
    scene.add(this.root);

    // Blob shadow: a dark disc on the snow instead of real shadow maps. Vertex
    // alpha fades it from the center (vertex 0) to clear at the rim.
    const disc = new CircleGeometry(0.6, 16);
    disc.rotateX(-Math.PI / 2);
    const count = disc.getAttribute('position').count;
    const rgba = new Float32Array(count * 4).fill(1);
    for (let i = 1; i < count; i++) rgba[i * 4 + 3] = 0;
    disc.setAttribute('color', new BufferAttribute(rgba, 4));
    this.shadowMaterial = new MeshBasicMaterial({
      color: 0x0b1a2a,
      vertexColors: true,
      transparent: true,
      opacity: SHADOW_OPACITY,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.shadow = new Mesh(disc, this.shadowMaterial);
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);
  }

  /**
   * Skis, or a snowboard (milestone 22) ridden regular or goofy: swaps the
   * rig's feet and board, and turns (and for goofy mirrors) the rig across
   * the board's heading.
   */
  setRide(board: boolean, goofy: boolean): void {
    this.board = board;
    this.goofy = board && goofy;
    this.rig.setBoard(board);
    // Regular: the rig's -X (the nose, the left foot's side) along the board's -Z.
    this.stance.rotation.y = board ? (this.goofy ? Math.PI / 2 : -Math.PI / 2) : 0;
    this.stance.scale.x = this.goofy ? -1 : 1;
  }

  /** On a snowboard, and goofy (see setRide). */
  get onBoard(): boolean {
    return this.board;
  }
  get isGoofy(): boolean {
    return this.goofy;
  }

  /** Drops all smoothing and blending and shows the pose as it is (start and respawn). */
  snap(pose: SkierPose): void {
    this.offset.identity();
    this.mode = pose.bailed ? 2 : pose.grounded ? 0 : 1;
    this.airWeight = pose.grounded ? 0 : 1;
    this.grabWeights.fill(0);
    this.bailWeight = pose.bailed ? 1 : 0;
    this.railWeight = pose.onRail ? 1 : 0;
    this.sitWeight = pose.sitting ? 1 : 0;
    this.noseWeight = pose.butter === 1 ? pose.butterAmount : 0;
    this.tailWeight = pose.butter === -1 ? pose.butterAmount : 0;
    this.lastPolePhase = pose.polePhase;
    this.skateArms = !this.rig.hasPoles && pose.polePhase < 1 ? 1 : 0;
    this.wasBailed = pose.bailed;
    this.fakieLook = 0;
  }

  /**
   * `firstArms` (0..1): how far into first person the game camera is
   * (milestone 18). The hands come up and forward and the poles angle ahead,
   * so arms and poles show at the bottom of the eye's view.
   */
  update(state: SkierPose, frameTime: number, firstArms = 0): void {
    const r = CONFIG.render;
    const ease = 1 - Math.exp(-r.tiltSmoothing * frameTime);

    // Orientation: on the snow, tilted to the slope (the sim's normal is
    // already smooth, so the skis follow it with no lag) and turned to the
    // heading; in the air, in a crash and round a 3D rail (whose heading is
    // in its own frame, which can flip from one step to the next upside
    // down), straight from the sim.
    const mode = state.bailed ? 2 : state.grounded ? 0 : 1;
    if (mode === 0 && !state.rail3d) {
      this.tilt.setFromUnitVectors(UP, state.normal);
      this.turn.setFromAxisAngle(UP, state.yaw);
      this.target.multiplyQuaternions(this.tilt, this.turn);
    } else {
      this.target.copy(state.orient);
    }
    if (mode !== this.mode) {
      // offset = target⁻¹ × what was on screen, so nothing jumps.
      this.offset.copy(this.target).invert().multiply(this.root.quaternion);
      this.mode = mode;
    }
    this.offset.slerp(IDENTITY, ease);
    this.root.quaternion.multiplyQuaternions(this.target, this.offset);

    // Blend weights.
    this.airWeight = approach(this.airWeight, state.grounded ? 0 : 1, frameTime / r.grabBlendTime);
    this.bailWeight = approach(this.bailWeight, state.bailed ? 1 : 0, frameTime / r.bailBlendTime);
    this.railWeight = approach(this.railWeight, state.onRail ? 1 : 0, frameTime / r.railBlendTime);
    // Onto a chair: sitting down as it scoops the skier up, standing as they slide off.
    this.sitWeight = approach(this.sitWeight, state.sitting ? 1 : 0, frameTime / 0.35);
    // The sim eases a press in and out on the snow but drops it at takeoff; ease that out here.
    this.noseWeight = approach(this.noseWeight, state.butter === 1 ? state.butterAmount : 0, frameTime / r.grabBlendTime);
    this.tailWeight = approach(this.tailWeight, state.butter === -1 ? state.butterAmount : 0, frameTime / r.grabBlendTime);
    let grabTotal = 0;
    for (let i = 0; i < GRABS.length; i++) {
      const w = approach(this.grabWeights[i] ?? 0, state.grab === i ? 1 : 0, frameTime / r.grabBlendTime);
      this.grabWeights[i] = w;
      grabTotal += w;
    }
    const sit = this.sitWeight;
    const live = (1 - this.bailWeight) * (1 - sit);
    // Switching grabs briefly overlaps two; keep the total at most 1.
    const grabScale = grabTotal > 1 ? live / grabTotal : live;
    const free = live - Math.min(grabTotal, 1) * live;

    if (this.board) {
      this.poseBoard(state, frameTime, firstArms, live, grabScale, free);
      this.placeShadow(state);
      return;
    }

    // A crash tumbles around the middle of the balled-up body, not the feet.
    const bw = this.bailWeight;
    this.root.position.lerpVectors(state.position, state.center, bw);
    this.rig.root.position.set(-TUMBLE_CENTER[0] * bw, -TUMBLE_CENTER[1] * bw, -TUMBLE_CENTER[2] * bw);

    // Body on the snow: stance, sinking into a crouch while ↑ is held, which
    // becomes a speed tuck when going fast. Braking sinks a little, and a
    // landing absorbs into a quick crouch. On a rail the knees stay soft. In
    // the air: knees up a little, tucking tighter the faster it rotates.
    const speed = Math.hypot(state.velocity.x, state.velocity.z);
    const tuck = smoothstep(r.tuckSpeedMin, r.tuckSpeedFull, speed);
    const squash = state.landDepth * landCurve(state.landTime);
    const groundCrouch =
      state.crouch * (1 - tuck) +
      state.brake * r.brakeSink * (1 - state.crouch) +
      squash * (1 - state.crouch) +
      this.railWeight * r.railCrouch * (1 - state.crouch);

    // Hockey stop: the skis swing sideways and the skier leans away from the
    // skid. Only part of a lean tilts the whole body; the rest comes from the
    // knees and hips (see angulate). Folded up in a crouch or tuck the legs
    // have no room for that, so more of the lean tilts the whole body.
    // On a rail, braking only sinks: the skis stay where ←/→ left them.
    const stop = state.brake * (1 - this.railWeight);
    const swing = stop * r.brakeTwist * state.brakeSide * live;
    const leanTotal = (state.lean + stop * r.brakeLean * state.brakeSide) * live;
    const onSnow = (1 - this.airWeight) * live;
    const deep = Math.min(1, groundCrouch + state.crouch * tuck);
    const legShare = (1 - r.leanBodyShare) * (1 - (1 - r.crouchAngulation) * deep);
    const bodyLean = leanTotal * (1 - legShare * onSnow);
    this.swing.rotation.y = swing;
    this.lean.rotation.z = bodyLean;

    const airCrouch = r.airCrouch + r.spinTuck * Math.min(1, state.spinRate / TUNING.air.flipRate);
    const air = this.airWeight;
    const p = this.pose;
    setPose(p, STANCE);
    addPoseDelta(p, STANCE, CROUCH, free * (groundCrouch * (1 - air) + airCrouch * air));
    addPoseDelta(p, STANCE, TUCK, free * state.crouch * tuck * (1 - air));
    addPoseDelta(p, STANCE, NOSE_PRESS, free * this.noseWeight * (1 - air));
    addPoseDelta(p, STANCE, TAIL_PRESS, free * this.tailWeight * (1 - air));
    for (let i = 0; i < GRABS.length; i++) {
      const w = (this.grabWeights[i] ?? 0) * grabScale;
      if (w > 0) addPoseDelta(p, STANCE, GRABS[i]!, w);
    }
    addPoseDelta(p, STANCE, TUMBLE, bw);
    addPoseDelta(p, STANCE, CHAIR, sit);
    // Each new push (the phase starting over) skates off the other leg.
    if (state.polePhase < this.lastPolePhase) this.skateLeg = this.skateLeg > 0 ? -1 : 1;
    this.lastPolePhase = state.polePhase;
    this.skateSide = !this.rig.hasPoles && !state.bailed && state.polePhase < 1 ? this.skateLeg : 0;
    // Quick to drop the arms when a push starts, slower to lift them back after the last one.
    const armsTo = this.skateSide !== 0 ? 1 : 0;
    this.skateArms += (armsTo - this.skateArms) * (1 - Math.exp(-frameTime / (armsTo > this.skateArms ? 0.15 : 0.45)));
    if (!state.bailed && sit < 0.5) {
      if (this.rig.hasPoles) poleStroke(p, state.polePhase);
      else {
        if (this.skateSide !== 0) skateStroke(p, state.polePhase, this.skateSide, onSnow);
        skateArms(p, state.polePhase, this.skateSide, this.skateArms * onSnow * (1 - deep));
      }
    }
    // The upper body turns back against the hockey-stop swing to keep facing
    // down the hill, and a little against each turn.
    const counter = -swing * r.brakeCounter - leanTotal * r.turnCounter * onSnow * (1 - deep);
    angulate(p, bodyLean, leanTotal - bodyLean, counter, onSnow, deep);
    if (firstArms > 0) raiseArms(p, firstArms * live, deep);
    this.rig.apply(p);
    // A cambered ski (milestone 42) presses flat on the snow and springs back to its arch in the air.
    this.rig.setCamber(this.airWeight);
    // On a rail the skis rest on the rail, not the snow.
    this.sitOnDrawnSnow(onSnow * (1 - this.railWeight) * (state.sitting ? 0 : 1));

    this.placeShadow(state);
  }

  /** The blob shadow sits on the drawn snow under the body and fades as it rises. */
  private placeShadow(state: SkierPose): void {
    const pos = state.center;
    const ground = groundAt(this.hf, pos.x, pos.z, this.groundNormal);
    const height = Math.max(0, pos.y - ground - (state.bailed ? CONFIG.bail.centerHeight : CONFIG.air.comHeight));
    const drawn = drawnHeightAt(this.hf, pos.x, pos.z);
    this.shadow.position.set(pos.x, drawn, pos.z).addScaledVector(this.groundNormal, 0.06);
    this.shadow.quaternion.setFromUnitVectors(UP, this.groundNormal);
    const fade = Math.max(0.15, 1 - height / 6);
    this.shadow.scale.setScalar(0.75 + 0.25 * fade);
    this.shadowMaterial.opacity = SHADOW_OPACITY * fade * this.fadeBy;
  }

  /** Shows or hides the rider and its shadow (milestone 27: another rider, drawn as a stand-in instead). */
  setVisible(on: boolean): void {
    this.root.visible = on;
    this.shadow.visible = on;
  }

  /** Fades the body and shadow (milestone 27: another rider shown as away); 1 is solid. */
  setFade(fade: number): void {
    if (fade === this.fadeBy) return;
    this.fadeBy = fade;
    this.rig.setOpacity(fade);
  }

  /** Takes the rider out of the scene and frees it (milestone 27: another rider left). */
  dispose(): void {
    this.root.removeFromParent();
    this.shadow.removeFromParent();
    this.rig.dispose();
    this.shadow.geometry.dispose();
    this.shadowMaterial.dispose();
  }

  /**
   * A snowboard's pose (milestone 22): the board's stance, crouch, tuck,
   * presses, grabs and style moves, rails, the chair and the crash, blended
   * as the skier's are; the board on its edge by the whole lean (the body
   * by its share, the rest from the hips and knees over the heels or the
   * toes); the back foot's push; the head turned back over the rear
   * shoulder riding fakie.
   */
  private poseBoard(state: SkierPose, frameTime: number, firstArms: number, live: number, grabScale: number, free: number): void {
    const r = CONFIG.render;
    const bw = this.bailWeight;
    const sit = this.sitWeight;
    this.root.position.lerpVectors(state.position, state.center, bw);
    this.rig.root.position.set(-BOARD_TUMBLE_CENTER[0] * bw, -BOARD_TUMBLE_CENTER[1] * bw, -BOARD_TUMBLE_CENTER[2] * bw);

    const speed = Math.hypot(state.velocity.x, state.velocity.z);
    const tuck = smoothstep(r.tuckSpeedMin, r.tuckSpeedFull, speed);
    const squash = state.landDepth * landCurve(state.landTime);
    const groundCrouch =
      state.crouch * (1 - tuck) +
      state.brake * r.brakeSink * (1 - state.crouch) +
      squash * (1 - state.crouch) +
      this.railWeight * r.railCrouch * (1 - state.crouch);

    // A board's hockey stop: it swings across the travel, the rider leaning
    // away from the skid. The board goes onto its edge by the whole lean.
    const stop = state.brake * (1 - this.railWeight);
    const swing = stop * r.brakeTwist * state.brakeSide * live;
    const leanTotal = (state.lean + stop * r.brakeLean * state.brakeSide) * live;
    const onSnow = (1 - this.airWeight) * live;
    const deep = Math.min(1, groundCrouch + state.crouch * tuck);
    const legShare = (1 - r.leanBodyShare) * (1 - (1 - r.crouchAngulation) * deep);
    const bodyLean = leanTotal * (1 - legShare * onSnow);
    this.swing.rotation.y = swing;
    this.lean.rotation.z = bodyLean;

    // The crash starts with a slam onto the side the body went over to: the
    // toes if the rider was moving the way the chest faces, else the heels.
    if (state.bailed && !this.wasBailed) {
      chest.set(this.goofy ? -1 : 1, 0, 0).applyQuaternion(state.orient);
      this.slamSide = chest.dot(state.velocity) > 0 ? 1 : -1;
    }
    this.wasBailed = state.bailed;
    const slam = state.bailed ? 1 - smoothstep(0.35, 0.8, state.bailTime) : 0;

    const airCrouch = r.airCrouch + r.spinTuck * Math.min(1, state.spinRate / TUNING.air.flipRate);
    const air = this.airWeight;
    const p = this.pose;
    setPose(p, BOARD_STANCE);
    addPoseDelta(p, BOARD_STANCE, BOARD_CROUCH, free * (groundCrouch * (1 - air) + airCrouch * air));
    addPoseDelta(p, BOARD_STANCE, BOARD_TUCK, free * state.crouch * tuck * (1 - air));
    addPoseDelta(p, BOARD_STANCE, BOARD_NOSE_PRESS, free * this.noseWeight * (1 - air));
    addPoseDelta(p, BOARD_STANCE, BOARD_TAIL_PRESS, free * this.tailWeight * (1 - air));
    for (let i = 0; i < BOARD_GRABS.length; i++) {
      const w = (this.grabWeights[i] ?? 0) * grabScale;
      if (w > 0) addPoseDelta(p, BOARD_STANCE, BOARD_GRABS[i]!, w);
    }
    addPoseDelta(p, BOARD_STANCE, BOARD_TUMBLE, bw * (1 - slam));
    addPoseDelta(p, BOARD_STANCE, this.slamSide > 0 ? BOARD_SLAM_TOE : BOARD_SLAM_HEEL, bw * slam);
    addPoseDelta(p, BOARD_STANCE, BOARD_CHAIR, sit);

    // The push: the back foot comes out of its binding (no poles on a board).
    this.lastPolePhase = state.polePhase;
    const pushing = !state.bailed && sit < 0.5 && state.polePhase < 1;
    // Snow kicks off the toe side, where the foot pushes: the board's right riding regular, its left goofy.
    this.skateSide = pushing ? (this.goofy ? -1 : 1) : 0;
    if (pushing) boardPush(p, state.polePhase, onSnow);

    // On an edge: the board rolls by the rest of the lean; over the heels the
    // hips sit back and down and the chest leans forward against them, over
    // the toes the hips press forward, the knees drive and the chest stays
    // up. Heel side is the board's left riding regular, its right goofy.
    const heel = (leanTotal - bodyLean) * (this.goofy ? -1 : 1) * onSnow;
    p.board.roll -= heel;
    p.pelvis[2] += heel * BOARD_EDGE.hips * (1 - deep);
    p.pelvis[1] -= Math.abs(heel) * BOARD_EDGE.sink * (1 - deep);
    p.chestPitch += heel * BOARD_EDGE.chest;
    for (let i = 0; i < 2; i++) {
      const h = p.hands[i === 0 ? 0 : 1];
      if (h.boardWeight > 0) continue;
      h.at[2] += heel * BOARD_EDGE.hips * (1 - deep);
      h.at[1] -= Math.abs(heel) * BOARD_EDGE.sink * (1 - deep);
    }

    // Riding fakie, the head turns back over the rear shoulder to see where it's going.
    nose.set(0, 0, -1).applyQuaternion(state.orient);
    const along = nose.dot(state.velocity);
    const backwards = !state.bailed && sit < 0.5 && along < -BOARD_FAKIE_SPEED ? 1 : 0;
    this.fakieLook += (backwards - this.fakieLook) * (1 - Math.exp(-frameTime / 0.25));
    p.headYaw -= this.fakieLook * BOARD_FAKIE.head;
    p.chestYaw -= this.fakieLook * BOARD_FAKIE.chest;

    if (firstArms > 0) raiseBoardArms(p, firstArms * live, deep);
    this.rig.apply(p);
    // On a rail the board rests on the rail, not the snow.
    this.sitOnDrawnSnow(onSnow * (1 - this.railWeight) * (state.sitting ? 0 : 1), BOARD_POINTS);
  }

  /**
   * The sim rides a smooth surface, but the snow is drawn as flat facets
   * with some jitter, a few centimeters off (more on the side banks). On the
   * snow, move the skier up or down so the skis rest on the drawn facets:
   * the lowest point of each ski touches, none sinks in.
   */
  private sitOnDrawnSnow(weight: number, points = SKI_POINTS): void {
    if (weight <= 0) return;
    this.root.updateMatrix();
    let lift = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i]!;
      // In a butter only the pressed end touches: the other is up off the snow.
      if ((pt[1] > 0 && this.noseWeight > 0.5) || (pt[1] < 0 && this.tailWeight > 0.5)) continue;
      skiPoint.set(pt[0], 0, pt[1]).applyQuaternion(this.swing.quaternion).applyMatrix4(this.root.matrix);
      lift = Math.max(lift, drawnHeightAt(this.hf, skiPoint.x, skiPoint.z) - skiPoint.y);
    }
    this.root.position.y += lift * weight;
  }
}

/** Points along the bottom of each ski (skier space x, z): tail, middle and tip where they touch the snow. */
const SKI_POINTS: readonly (readonly [number, number])[] = [
  [-STANCE_HALF_WIDTH, 0.7],
  [-STANCE_HALF_WIDTH, 0],
  [-STANCE_HALF_WIDTH, -0.7],
  [STANCE_HALF_WIDTH, 0.7],
  [STANCE_HALF_WIDTH, 0],
  [STANCE_HALF_WIDTH, -0.7],
];
const skiPoint = new Vector3();
/** A board's bottom where it touches the snow (the heading's frame x, z): nose, tail, and each edge under the bindings and at the middle. */
const BOARD_POINTS: readonly (readonly [number, number])[] = [
  [0, -0.7],
  [0, 0.7],
  [-0.12, -0.26],
  [0.12, -0.26],
  [-0.12, 0],
  [0.12, 0],
  [-0.12, 0.26],
  [0.12, 0.26],
];
const chest = new Vector3();
const nose = new Vector3();
/** On a board's edge, per radian of the lean the legs take: how far (m) the hips move toward the heels (or the toes), how far they sink, and how far the chest pitches forward against them (or back up over the toes). */
const BOARD_EDGE = { hips: 0.32, sink: 0.12, chest: 0.35 };
/** Riding fakie faster than this (m/s) backwards, the head and chest turn back (radians) over the rear shoulder. */
const BOARD_FAKIE_SPEED = 1;
const BOARD_FAKIE = { head: 1.45, chest: 0.4 };
/** First person on a board: how far (m) the front and rear hands move into the view. The eye looks over the front shoulder toward the nose, so the front hand drops and comes round to the toe side (out of the line of sight, at the view's lower right), and the rear one comes forward. */
const FIRST_BOARD_FRONT: readonly [number, number, number] = [0.12, -0.08, -0.32];
const FIRST_BOARD_REAR: readonly [number, number, number] = [-0.1, 0.1, -0.2];

/**
 * Turns from the knees and hips. The rig sits in the lean group, already
 * tilted by bodyLean; legLean is the rest of the turn's lean. Here:
 * - the feet stay on the snow even though the group is tilted,
 * - the skis roll onto their edges by the full lean,
 * - the hips move into the turn and sink, the knees point into it,
 * - the upper body turns by `counter` to face down the hill,
 * and the hands travel with the upper body. `deep` (0..1) is how far into a
 * crouch or tuck the skier is, which keeps the hips from sinking further. `weight` fades it all out in
 * the air and in a crash.
 */
function angulate(p: PoseBuffer, bodyLean: number, legLean: number, counter: number, weight: number, deep: number): void {
  const r = CONFIG.render;
  if (weight > 0) {
    const tilt = Math.tan(bodyLean);
    for (let i = 0; i < 2; i++) {
      const f = p.feet[i === 0 ? 0 : 1];
      // Keep the ski on the snow plane outside the tilted group.
      f.ankle[1] -= f.ankle[0] * tilt * weight;
      f.roll += legLean * weight;
      f.knee[0] -= legLean * r.kneeDrive * weight;
    }
    // Inside of a left turn (lean > 0) is the skier's left, -X.
    const shiftX = -legLean * r.hipShift * weight;
    // Folded into a crouch or tuck the hips are already low: they don't sink
    // further, and the outside leg reaches down to the snow instead.
    const drop = (Math.abs(STANCE_HALF_WIDTH * tilt) + Math.abs(bodyLean + legLean) * r.turnSink) * (1 - deep) * weight;
    p.pelvis[0] += shiftX;
    p.pelvis[1] -= drop;
    for (let i = 0; i < 2; i++) {
      const h = p.hands[i === 0 ? 0 : 1];
      if (h.grab !== undefined && h.weight > 0) continue;
      h.at[0] += shiftX;
      h.at[1] -= drop;
    }
  }
  if (counter === 0) return;
  // Turn the upper body, and the hands with it, about the hips.
  p.pelvisYaw += counter * 0.4;
  p.chestYaw += counter * 0.6;
  const c = Math.cos(counter);
  const s = Math.sin(counter);
  for (let i = 0; i < 2; i++) {
    const h = p.hands[i === 0 ? 0 : 1];
    turnY(h.at, c, s, p.pelvis[0], p.pelvis[2]);
    turnY(h.pole, c, s, 0, 0);
    turnY(h.elbow, c, s, 0, 0);
  }
}

/**
 * First person: how far the hands move from where the pose put them (skier
 * space, left hand; the right mirrors x), and how far the poles turn: up and
 * forward into the eye's view. Offsets, so a crouch, a tuck and the pole
 * stroke still move them.
 */
const FIRST_HAND_SHIFT: readonly [number, number, number] = [-0.01, 0.34, -0.29];
const FIRST_POLE_SHIFT: readonly [number, number, number] = [-0.07, 0.02, -1.05];

/**
 * Brings the hands (and poles) into the eye's view, by `w`, leaving a
 * grabbing hand on its grab. Folded into a crouch or tuck (`deep`) the head
 * is already down by the hands, so they rise less (else they'd fill the view).
 */
function raiseArms(p: PoseBuffer, w: number, deep: number): void {
  const rise = 1 - 0.6 * deep;
  const turn = 1 - 0.85 * deep;
  for (let i = 0; i < 2; i++) {
    const h = p.hands[i === 0 ? 0 : 1];
    const k = w * (h.grab !== undefined ? 1 - h.weight : 1);
    if (k <= 0) continue;
    const sx = i === 0 ? 1 : -1;
    h.at[0] += FIRST_HAND_SHIFT[0] * sx * k;
    h.at[1] += FIRST_HAND_SHIFT[1] * k * rise;
    h.at[2] += FIRST_HAND_SHIFT[2] * k * rise;
    h.pole[0] += FIRST_POLE_SHIFT[0] * sx * k * turn;
    h.pole[1] += FIRST_POLE_SHIFT[1] * k * turn;
    h.pole[2] += FIRST_POLE_SHIFT[2] * k * turn;
  }
}

/** First person on a board: the hands come up into the view, the front one toward the nose, less when folded down (a board's raiseArms). */
function raiseBoardArms(p: PoseBuffer, w: number, deep: number): void {
  const rise = 1 - 0.6 * deep;
  for (let i = 0; i < 2; i++) {
    const h = p.hands[i === 0 ? 0 : 1];
    const k = w * (1 - Math.min(1, h.boardWeight));
    if (k <= 0) continue;
    const shift = i === 0 ? FIRST_BOARD_FRONT : FIRST_BOARD_REAR;
    h.at[0] += shift[0] * k;
    h.at[1] += shift[1] * k * rise;
    h.at[2] += shift[2] * k * rise;
  }
}

/**
 * A board's push (milestone 22), on the pole push's timing like the skating
 * push: the back foot comes out of its binding, plants on the snow on the
 * toe side, drives back along the board while the push force acts, lifts,
 * and steps back in; the hips sit over the front foot and the shoulders
 * open toward the nose. `weight` fades it out off the snow.
 */
function boardPush(p: PoseBuffer, phase: number, weight: number): void {
  if (phase >= 1 || weight <= 0) return;
  const s = TUNING.skier;
  const plant = s.polePlantTime / s.polePushInterval;
  const done = Math.min(0.95, (s.polePlantTime + s.polePushTime) / s.polePushInterval);
  SKATE_TIMES[1] = plant;
  SKATE_TIMES[2] = (plant + done) / 2;
  SKATE_TIMES[3] = done;
  const k = (keys: readonly number[]): number => keyed(SKATE_TIMES, keys, phase);
  const foot = p.feet[1];
  const back = k(PUSH.back) * PUSH_BACK;
  foot.ankle[0] = PUSH_FOOT.ankle[0] + back;
  foot.ankle[1] = PUSH_FOOT.ankle[1] + k(PUSH.lift);
  foot.ankle[2] = PUSH_FOOT.ankle[2] + back * 0.15;
  foot.yaw = PUSH_FOOT.yaw ?? 0;
  foot.pitch = k(PUSH.toe);
  foot.roll = 0;
  p.board.free += (1 - p.board.free) * k(PUSH.free) * weight;
  const w = k(PUSH.weight) * weight;
  p.pelvis[0] -= 0.08 * w;
  p.pelvis[1] -= 0.14 * w;
  p.pelvisYaw += 0.25 * w;
  p.chestYaw += 0.3 * w;
}
/** A board's push keys (at SKATE_TIMES): out of the binding (0..1), back along the board (0..1 of PUSH_BACK), lifted (m), the toe pointed (radians), the weight over the front foot (0..1). */
const PUSH = {
  free: [0, 1, 1, 1, 0],
  back: [0, 0, 0.5, 1, 0.4],
  lift: [0.1, 0, 0, 0.06, 0.12],
  toe: [0, 0, 0, -0.3, 0],
  weight: [0, 0.8, 1, 0.9, 0],
} as const;

/** Rotates a point or direction about the vertical axis through (cx, cz). */
function turnY(v: [number, number, number], c: number, s: number, cx: number, cz: number): void {
  const x = v[0] - cx;
  const z = v[2] - cz;
  v[0] = cx + x * c + z * s;
  v[2] = cz - x * s + z * c;
}

/**
 * Pole push, keyed to the sim's push timing: the hands reach forward and
 * plant the poles by the boots, drive back past the hips while the push
 * force acts, then swing back to the riding position.
 */
function poleStroke(p: PoseBuffer, phase: number): void {
  if (phase >= 1) return;
  const s = TUNING.skier;
  const plant = s.polePlantTime / s.polePushInterval;
  const done = Math.min(0.95, (s.polePlantTime + s.polePushTime) / s.polePushInterval);

  // reach: hands forward (+) or back (-) in meters. The pole goes riding ->
  // planted -> pushed through -> riding; `from`/`to` pick the two angles.
  // `elbow` is how far the elbows have turned to point back (ELBOW_PUSH).
  let reach: number;
  let lift: number;
  let crunch = 0;
  let elbow: number;
  let from: PoleKey;
  let to: PoleKey;
  let t: number;
  if (phase < plant) {
    t = ease(phase / plant);
    reach = 0.34 * t;
    lift = 0.22 * t;
    elbow = t;
    from = 'riding';
    to = 'planted';
  } else if (phase < done) {
    t = ease((phase - plant) / (done - plant));
    reach = 0.34 - 0.7 * t;
    // The hands drive down past the hips in an arc, so the arms stay open
    // while the crunch brings the shoulders forward.
    lift = 0.22 - 0.34 * t - 0.16 * Math.sin(Math.PI * t);
    crunch = 0.32 * Math.sin(Math.PI * t);
    elbow = 1;
    from = 'planted';
    to = 'pushed';
  } else {
    t = ease((phase - done) / (1 - done));
    reach = -0.36 * (1 - t);
    lift = -0.12 * (1 - t);
    elbow = 1 - t;
    from = 'pushed';
    to = 'riding';
  }

  p.chestPitch += crunch;
  for (let i = 0; i < 2; i++) {
    const h = p.hands[i === 0 ? 0 : 1];
    const mirror = i === 0 ? 1 : -1;
    h.at[0] += (-HAND_WIDE * mirror - h.at[0]) * elbow * Math.max(0, 1 - Math.abs(h.at[0]) / HAND_WIDE);
    h.at[1] += lift;
    h.at[2] -= reach;
    for (let k = 0; k < 3; k++) {
      const riding = h.pole[k] ?? 0;
      const sign = k === 0 ? mirror : 1;
      const a = poleAngle(from, riding, k, sign);
      h.pole[k] = a + (poleAngle(to, riding, k, sign) - a) * t;
      const bend = h.elbow[k] ?? 0;
      h.elbow[k] = bend + ((ELBOW_PUSH[k] ?? 0) * sign - bend) * elbow;
    }
  }
}

/**
 * Skating push, with the poles off, on the pole push's timing (so the sim's
 * push is the same either way). `side` is the pushing leg (-1 left, 1
 * right). Its ski steps out and angles out into a V while the weight moves
 * over the other ski, drives out and back on its inside edge while the
 * push force acts, lifts its tail off the snow at the end, then comes back
 * in (the arms: skateArms). `weight` fades it out off the snow.
 */
function skateStroke(p: PoseBuffer, phase: number, side: number, weight: number): void {
  if (phase >= 1 || weight <= 0) return;
  const s = TUNING.skier;
  const plant = s.polePlantTime / s.polePushInterval;
  const done = Math.min(0.95, (s.polePlantTime + s.polePushTime) / s.polePushInterval);
  SKATE_TIMES[1] = plant;
  SKATE_TIMES[2] = (plant + done) / 2;
  SKATE_TIMES[3] = done;
  const k = (keys: readonly number[]): number => keyed(SKATE_TIMES, keys, phase) * weight;

  const foot = p.feet[side < 0 ? 0 : 1];
  const out = k(SKATE.out);
  foot.ankle[0] += side * out;
  foot.ankle[1] += k(SKATE.lift);
  foot.ankle[2] += k(SKATE.back);
  // Angled out: the right ski's tip turns right (yaw < 0), the left's left.
  foot.yaw -= side * k(SKATE.yaw);
  // On its inside edge: the right ski rolls left (roll > 0).
  foot.roll += side * k(SKATE.edge);
  foot.pitch += k(SKATE.tail);

  // Weight over the gliding ski: hips across and down, chest leaning over it.
  const w = k(SKATE.weight);
  p.pelvis[0] -= side * 0.075 * w;
  p.pelvis[1] -= 0.05 * w;
  p.chestRoll += side * 0.1 * w;
  p.chestYaw -= side * 0.12 * w;
}

/**
 * Skating arms: `relax` (0..1) lowers the hands from holding poles to
 * hanging loose by the sides, and during a push (`side`, as skateStroke's)
 * the arm across from the pushing leg swings a little forward, the other a
 * little back, as in walking.
 */
function skateArms(p: PoseBuffer, phase: number, side: number, relax: number): void {
  if (relax <= 0) return;
  const swing = side !== 0 && phase < 1 ? Math.sin(Math.PI * phase) * relax : 0;
  for (let i = 0; i < 2; i++) {
    const h = p.hands[i === 0 ? 0 : 1];
    const handSide = i === 0 ? -1 : 1;
    h.at[0] += (handSide * SKATE_ARMS.hang[0] - h.at[0]) * relax;
    h.at[1] += (SKATE_ARMS.hang[1] - h.at[1]) * relax;
    h.at[2] += (SKATE_ARMS.hang[2] - h.at[2]) * relax;
    const forward = handSide !== side;
    h.at[1] += (forward ? SKATE_ARMS.lift : 0) * swing;
    h.at[2] += (forward ? -SKATE_ARMS.forward : SKATE_ARMS.back) * swing;
  }
}
/** Where the right hand hangs while skating (the left mirrors it), and how far (m) each push swings the arms. */
const SKATE_ARMS = { hang: [0.3, 0.86, -0.12], forward: 0.14, back: 0.1, lift: 0.04 } as const;

/** When each skating key is reached, as a share of the push cycle (start, plant, mid push, push done, back): set from TUNING per call. */
const SKATE_TIMES = [0, 0.14, 0.48, 0.82, 1];
/** The skating push's keys (see SKATE_TIMES): meters, radians, or 0..1 weights. The tail lifts about the tip, so the tip stays on the snow. */
const SKATE = {
  out: [0, 0.08, 0.2, 0.3, 0],
  back: [0, 0, 0.1, 0.22, 0],
  lift: [0, 0, 0.01, 0.14, 0],
  yaw: [0, 0.17, 0.33, 0.44, 0],
  edge: [0, 0.15, 0.32, 0.18, 0],
  tail: [0, 0, 0, -0.16, 0],
  weight: [0, 0.6, 1, 0.9, 0],
} as const;

/** The value of `keys` (at `times`) at `t`, eased between keys. */
function keyed(times: readonly number[], keys: readonly number[], t: number): number {
  for (let i = 1; i < times.length; i++) {
    const t1 = times[i]!;
    if (t <= t1) {
      const t0 = times[i - 1]!;
      const a = keys[i - 1]!;
      return a + (keys[i]! - a) * ease((t - t0) / (t1 - t0 || 1));
    }
  }
  return keys[keys.length - 1]!;
}

type PoleKey = 'riding' | 'planted' | 'pushed';

/** One component of a pole direction key; `riding` is the pose's own pole. */
function poleAngle(key: PoleKey, riding: number, k: number, sign: number): number {
  if (key === 'riding') return riding;
  return ((key === 'planted' ? POLE_PLANTED[k] : POLE_PUSHED[k]) ?? 0) * sign;
}

function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Landing absorb: down fast, back up over the rest of squashTime. 1 at the bottom. */
function landCurve(t: number): number {
  const down = 0.07;
  if (t < down) return t / down;
  return Math.max(0, 1 - (t - down) / (TUNING.landing.squashTime - down));
}

function approach(value: number, target: number, maxDelta: number): number {
  if (value < target) return Math.min(value + maxDelta, target);
  return Math.max(value - maxDelta, target);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  return ease((x - edge0) / (edge1 - edge0));
}
