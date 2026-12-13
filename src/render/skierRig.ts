import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Sphere,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEFAULT_OUTFIT, GARMENTS, isCustomPattern, type Garment, type Outfit, type Pattern } from '../core/outfit.ts';
import { boardGraphic, boardType } from '../core/boards.ts';
import { skiGraphic, skiType, type Side } from '../core/skis.ts';
import { BINDINGS, BINDING_YAW } from './boardPoses.ts';
import { clothMaterial } from './cloth.ts';
import type { PoseBuffer } from './poseBlend.ts';
import { buildSkiGeometry } from './skiModel.ts';
import type { PoseDef, Vec3 } from './skierPoses.ts';
import { FADED_COLORS, FADED_CUFF, FADED_LINING, FADED_POCKET, printShades, SWEATER_COLORS, SWEATER_CUFF, SWEATER_LINING, SWEATER_POCKET } from './camo.ts';
import { BODY_PANEL, CUFFS, LEG_LEFT, LEG_RIGHT, POCKETS, SEAT_PANEL, SLEEVE_LEFT, SLEEVE_RIGHT, WEAR_SPLIT, wearArt, wearOffsets, wearPanels } from './wearPanels.ts';

// Low-poly freeskier: a roomy shell jacket down to the thighs, wide pants over
// chunky boots, a snug matte helmet, small goggles and a neck gaiter that
// close up the face, twin-tip skis and poles. Each body segment is its own
// mesh (vertex colors, flat shading, one shared material) placed every pose
// by a small solver: hips, chest and head are rigid; knees and elbows come
// from two-bone IK so hands and feet land where the pose says. The jacket's
// hem is the one part rebuilt every pose, so it rides up over the thighs.
// Colors, headwear and skis come from the Locker's outfit; changing it rebuilds
// only the parts it touches (setOutfit), never per frame.
//
// On a snowboard (milestone 22, setBoard) the skis and poles go: the feet
// are soft boots in bindings, one board mesh lies under both, and a pose
// places the board (applyBoard), the ankles following its bindings.

const FIXED = {
  vent: '#0e0f12',
  /** What a mirrored lens reflects: its top half takes a little of the sky's blue. */
  lensSky: '#9fc3e6',
  zip: '#16181c',
  bootSole: '#202328',
  buckle: '#c9ced6',
  binding: '#1c1f25',
  /** A snowboard binding's highback and straps, and the straps' ratchets. */
  boardBinding: '#23262c',
  ratchet: '#9aa2ad',
  poleShaft: '#b8c0c9',
  poleDark: '#1c1f25',
  hatRed: '#c3262e',
  hatFur: '#f3f1ec',
  pumpkin: '#e8761e',
  pumpkinGroove: '#c95f14',
  pumpkinFlesh: '#f6c05a',
  stem: '#6e6a2c',
  /** The carved face: a dark hollow by day; glowing at night (setGlow). */
  carvedDark: '#2a1206',
  carvedGlow: '#ffb43a',
};

/** Body proportions in meters. */
export const BODY = {
  /** Ankle joint above the ski base, and behind the ski's middle. */
  ankleHeight: 0.16,
  ankleBack: 0.02,
  shin: 0.43,
  thigh: 0.43,
  hipWidth: 0.088,
  hipDrop: 0.03,
  /** Pelvis center to the base of the neck. */
  spine: 0.52,
  shoulderWidth: 0.19,
  shoulderDrop: 0.07,
  upperArm: 0.29,
  forearm: 0.25,
  /** Wrist to the middle of the glove. */
  hand: 0.05,
};

/** Goggle height above the base of the neck; also roughly the middle of the head. */
const GOGGLE_Y = 0.205;

/** Range (degrees) a ski boot lets the foot sit at relative to the shin. */
const ANKLE_MIN = 55;
const ANKLE_MAX = 145;

/** Joint hints used when a pose leaves them out, per side (index 0 left, 1 right). */
export const DEFAULT_HINTS = {
  knee: [
    [-0.15, 0.05, -1],
    [0.15, 0.05, -1],
  ],
  elbow: [
    [-0.7, -0.4, 0.5],
    [0.7, -0.4, 0.5],
  ],
  pole: [
    [-0.18, -0.8, 0.55],
    [0.18, -0.8, 0.55],
  ],
} as const satisfies Record<string, readonly [Vec3, Vec3]>;

const DOWN = new Vector3(0, -1, 0);

export class SkierRig {
  readonly root = new Group();
  private readonly pelvis: Mesh;
  private readonly torso: Mesh;
  private readonly hem: JacketLower;
  private readonly head: Mesh;
  private readonly upperArms: Mesh[] = [];
  private readonly forearms: Mesh[] = [];
  private readonly thighs: Mesh[] = [];
  private readonly shins: Mesh[] = [];
  private readonly feet: Mesh[] = [];
  private readonly poles: Mesh[] = [];
  /** The snowboard (milestone 22): hidden on skis. */
  private readonly board: Mesh;
  private boardMode = false;
  private readonly boardPos = new Vector3();
  private readonly boardQ = new Quaternion();

  // Solved joint positions and orientations (skier space), reused every pose.
  private readonly pelvisPos = new Vector3();
  private readonly pelvisQ = new Quaternion();
  private readonly chestQ = new Quaternion();
  private readonly headQ = new Quaternion();
  private readonly hips = [new Vector3(), new Vector3()];
  private readonly knees = [new Vector3(), new Vector3()];
  private readonly ankles = [new Vector3(), new Vector3()];
  private readonly footQs = [new Quaternion(), new Quaternion()];
  private readonly shoulders = [new Vector3(), new Vector3()];
  private readonly elbows = [new Vector3(), new Vector3()];
  private readonly hands = [new Vector3(), new Vector3()];

  /** Middle of the head and midpoint between the ankles, in skier space, after the last pose. */
  readonly headCenter = new Vector3();
  readonly feetCenter = new Vector3();
  /** Largest distance (m) a hand or foot fell short of its target in the last pose. */
  reachError = 0;
  /** Largest amount (degrees) a foot was bent past what a boot allows in the last pose. */
  ankleError = 0;

  /** Santa hat (cloth, so it sways) and the pumpkin's carved face (unlit, for its glow); children of the head. */
  private readonly hat: Mesh;
  private readonly face: Mesh;
  private readonly material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private readonly glowMaterial = new MeshBasicMaterial({ color: FIXED.carvedDark });
  private outfit: Outfit;
  /** First person: the head is hidden; the body below the neck is hidden too (all but the boots and skis). See setHidden. */
  private headHidden = false;
  private bodyHidden = false;
  private grabHidden: 0 | 1 | 2 = 0;

  constructor(outfit: Outfit = DEFAULT_OUTFIT) {
    this.outfit = { ...outfit };
    const add = (geometry: BufferGeometry): Mesh => {
      const mesh = new Mesh(geometry, this.material);
      this.root.add(mesh);
      return mesh;
    };
    const c = colors(outfit);
    const jacket = wear(outfit, 'jacket');
    const pants = wear(outfit, 'pants');

    // The seat of the pants, under the jacket's hem.
    this.pelvis = add(buildPelvis(pants));
    this.torso = add(buildTorso(jacket, outfit.headwear === 'hood', outfit));
    this.hem = new JacketLower(jacket);
    this.root.add(this.hem.mesh);
    this.head = add(buildHead(outfit));
    this.hat = new Mesh(new BufferGeometry(), clothMaterial);
    this.face = new Mesh(new BufferGeometry(), this.glowMaterial);
    this.head.add(this.hat, this.face);
    this.setHeadwear();
    // Both sides share one geometry, apart from the feet (buckles on the
    // outside), with striped pants the shins (the stripe runs down the
    // outside), and on a painted garment its forearms or shins (setPairs).
    const pole = buildPole();
    for (const side of [-1, 1] as const) {
      this.upperArms.push(add(buildUpperArm(jacket, side)));
      this.forearms.push(add(new BufferGeometry()));
      this.thighs.push(add(buildThigh(pants, side)));
      this.shins.push(add(new BufferGeometry()));
      this.feet.push(add(buildFoot(c.boots, buildSki(outfit, side), outfit.bindings)));
      this.poles.push(add(pole));
    }
    this.setShins(pants, c.boots);
    this.setForearms(jacket, c.mittens);
    this.board = add(new BufferGeometry());
    this.board.visible = false;
    this.setPoles();
  }

  /** Whether the skier carries poles (without them, the push is a skating step: see SkierView). A board never has them. */
  get hasPoles(): boolean {
    return this.outfit.poles && !this.boardMode;
  }

  /** How far the avalanche pack stands off the back (0 without it): the dev model slung there moves out by this. */
  get packDepth(): number {
    return this.outfit.pack ? PACK_DEPTH : 0;
  }

  /** True while riding a snowboard (setBoard). */
  get onBoard(): boolean {
    return this.boardMode;
  }

  /**
   * Skis (false) or a snowboard (true, milestone 22): swaps the feet between
   * ski boots on skis and snowboard boots in bindings, shows the board and
   * hides the poles. The board is always built regular (nose toward -X);
   * SkierView mirrors the whole rig for goofy. Poses must then come from
   * render/boardPoses.ts.
   */
  setBoard(on: boolean): void {
    if (on === this.boardMode) return;
    this.boardMode = on;
    const boots = colors(this.outfit).boots;
    this.feet.forEach((m, i) => {
      const side = i === 0 ? -1 : 1;
      swap([m], on ? buildBoardFoot(side, boots, this.outfit.bindings) : buildFoot(boots, buildSki(this.outfit, side), this.outfit.bindings));
    });
    swap([this.board], on ? buildBoard(this.outfit) : new BufferGeometry());
    this.board.visible = on;
    this.setPoles();
  }

  /** Changes colors, patterns, headwear, skis or poles, rebuilding only the parts that change (the old geometry is freed). */
  setOutfit(next: Outfit): void {
    const prev = this.outfit;
    this.outfit = { ...next };
    const changed = (...keys: (keyof Outfit)[]): boolean => keys.some((k) => prev[k] !== next[k]);
    const c = colors(next);
    const jacket = wear(next, 'jacket');
    const pants = wear(next, 'pants');
    const pantsChanged = changed('pants', 'pantsPattern', 'pantsAccent');
    const jacketChanged = changed('jacket', 'jacketPattern', 'jacketAccent');
    const hoodChanged = (prev.headwear === 'hood') !== (next.headwear === 'hood');
    if (pantsChanged) {
      swap([this.pelvis], buildPelvis(pants));
      this.thighs.forEach((m, i) => swap([m], buildThigh(pants, i === 0 ? -1 : 1)));
    }
    if (jacketChanged || hoodChanged || changed('pack', 'packColor', 'packAccent')) swap([this.torso], buildTorso(jacket, next.headwear === 'hood', next));
    if (jacketChanged) {
      if (this.hem.recolor(jacket)) this.refitHem();
      this.upperArms.forEach((m, i) => swap([m], buildUpperArm(jacket, i === 0 ? -1 : 1)));
    }
    if (jacketChanged || changed('mittens')) this.setForearms(jacket, c.mittens);
    if (pantsChanged || changed('boots')) this.setShins(pants, c.boots);
    if (changed('boots', 'bindings', 'ski', 'skiGraphic')) {
      this.feet.forEach((m, i) => {
        const side = i === 0 ? -1 : 1;
        swap([m], this.boardMode ? buildBoardFoot(side, c.boots, next.bindings) : buildFoot(c.boots, buildSki(next, side), next.bindings));
      });
    }
    // The hood is the jacket's colors and pattern (milestone 37).
    if (changed('helmet', 'goggleFrame', 'goggleLens', 'goggleStrap', 'gaiter', 'headwear') || (next.headwear === 'hood' && jacketChanged)) {
      swap([this.head], buildHead(next));
      this.setHeadwear();
    }
    if (changed('poles')) this.setPoles();
    if (this.boardMode && changed('board', 'boardGraphic')) swap([this.board], buildBoard(next));
  }

  /** Rebuilds the skis (or the board, when riding one) from their graphic as it is now (a custom graphic changes in the editor but keeps its id). */
  repaintSkis(): void {
    if (this.boardMode) {
      swap([this.board], buildBoard(this.outfit));
      return;
    }
    const boots = colors(this.outfit).boots;
    this.feet.forEach((m, i) => {
      const side = i === 0 ? -1 : 1;
      swap([m], buildFoot(boots, buildSki(this.outfit, side), this.outfit.bindings));
    });
  }

  /**
   * A painted jacket or pants (milestone 23 part 2) changed in the editor
   * (its squares change in place under the same pattern id, so setOutfit
   * sees nothing): rebuilds that garment's parts once, as a pattern change would.
   */
  repaintWear(garment: Garment): void {
    const c = colors(this.outfit);
    const w = wear(this.outfit, garment);
    if (garment === 'pants') {
      swap([this.pelvis], buildPelvis(w));
      this.thighs.forEach((m, i) => swap([m], buildThigh(w, i === 0 ? -1 : 1)));
      this.setShins(w, c.boots);
      return;
    }
    swap([this.torso], buildTorso(w, this.outfit.headwear === 'hood', this.outfit));
    if (this.hem.recolor(w)) this.refitHem();
    this.upperArms.forEach((m, i) => swap([m], buildUpperArm(w, i === 0 ? -1 : 1)));
    this.setForearms(w, c.mittens);
    // The hood up shows the painted squares too.
    if (this.outfit.headwear === 'hood') swap([this.head], buildHead(this.outfit));
  }

  /** Fits a lower jacket made again to the pose last applied (the stage's rig is posed only when its ride changes). */
  private refitHem(): void {
    this.hem.fit(this.pelvisPos, this.pelvisQ, this.chestQ, this.hips, this.knees);
  }

  /** Builds the shins: one geometry for both, or one each when the pants are striped or painted. */
  private setShins(pants: Wear, boot: Color): void {
    setPairs(this.shins, pants.pattern === 'stripes' || pants.squares !== null, (side) => buildShin(pants, boot, side));
  }

  /** Builds the forearms: one geometry for both, or one each when the jacket is painted. */
  private setForearms(jacket: Wear, mitten: Color): void {
    setPairs(this.forearms, jacket.squares !== null, (side) => buildForearm(jacket, mitten, side));
  }

  private setPoles(): void {
    for (const m of this.poles) m.visible = this.outfit.poles && !this.boardMode && !this.bodyHidden;
  }

  /**
   * First person (milestone 18): hides the head (with the helmet or hat, the
   * goggles, the strap, the hood and the hat's and the pumpkin's child
   * meshes); with `grab` 1 everything but the forearms (mittens), poles,
   * boots and skis (looking straight down at a grab, the jacket and legs
   * would fill the view from inches away), and with 2 the legs stay too (a
   * japan or a spread eagle reads only with them); with `body` everything
   * but the boots and skis. Only visibility changes, so nothing is rebuilt
   * and no draw call is added.
   */
  setHidden(head: boolean, body: boolean, grab: 0 | 1 | 2 = 0): void {
    if (head === this.headHidden && body === this.bodyHidden && grab === this.grabHidden) return;
    this.headHidden = head;
    this.bodyHidden = body;
    this.grabHidden = grab;
    this.head.visible = !head;
    const shown = !body;
    const bodyShown = shown && grab === 0;
    const legsShown = shown && grab !== 1;
    this.pelvis.visible = legsShown;
    this.torso.visible = bodyShown;
    this.hem.mesh.visible = bodyShown;
    for (let i = 0; i < 2; i++) {
      this.upperArms[i]!.visible = bodyShown;
      this.forearms[i]!.visible = shown;
      this.thighs[i]!.visible = legsShown;
      this.shins[i]!.visible = legsShown;
    }
    this.setPoles();
  }

  /**
   * The middle of the head at the goggles' height (`middle`) and how the
   * head is turned (`orientation`), in world space, for the pose last
   * applied; the eyes are EYE_FORWARD in front of that middle. It brings the
   * head's world matrix (and its parents') up to date to read them; nothing
   * allocates.
   */
  eye(middle: Vector3, orientation: Quaternion): void {
    this.head.updateWorldMatrix(true, false);
    this.head.matrixWorld.decompose(middle, orientation, eyeScale);
    middle.copy(HEAD_MIDDLE).applyMatrix4(this.head.matrixWorld);
  }

  /** How brightly the pumpkin's carved face glows: 0 by day (a dark hollow), 1 at night. */
  /**
   * How far a cambered ski (milestone 42) shows its arch: 0 pressed flat
   * on the snow, 1 off it (in the air, and in the ski editor). Per frame;
   * nothing to do for skis without camber.
   */
  setCamber(amount: number): void {
    for (const f of this.feet) if (f.morphTargetInfluences) f.morphTargetInfluences[0] = amount;
  }

  setGlow(amount: number): void {
    this.glowMaterial.color.set(FIXED.carvedDark).lerp(glowColor, Math.min(1, Math.max(0, amount)));
  }

  /** The part meshes by name (index 0 left, 1 right), for checks such as tools/model/clearance.ts. */
  parts(): Record<'pelvis' | 'torso' | 'hem' | 'head' | 'board', Mesh> & Record<'upperArms' | 'forearms' | 'thighs' | 'shins' | 'feet' | 'poles', readonly Mesh[]> {
    const { pelvis, torso, head, upperArms, forearms, thighs, shins, feet, poles, board } = this;
    return { pelvis, torso, hem: this.hem.mesh, head, upperArms, forearms, thighs, shins, feet, poles, board };
  }

  /**
   * Fades the body's main material (milestone 27: another rider shown as
   * away); 1 is solid. The shared cloth parts (a hat, the hood) stay solid.
   */
  setOpacity(opacity: number): void {
    const see = opacity < 1;
    if (this.material.transparent !== see) {
      this.material.transparent = see;
      this.material.needsUpdate = true;
    }
    this.material.opacity = opacity;
  }

  /** Frees every geometry and material (the rig is not used again). */
  dispose(): void {
    const seen = new Set<BufferGeometry>();
    this.root.traverse((o) => {
      if (o instanceof Mesh) seen.add(o.geometry as BufferGeometry);
    });
    for (const g of seen) g.dispose();
    this.material.dispose();
    this.glowMaterial.dispose();
  }

  /** Builds what sways (the Santa hat, the beanie's pom) and the carved face for the current headwear (or neither). */
  private setHeadwear(): void {
    const hw = this.outfit.headwear;
    swap([this.hat], hw === 'santa' ? buildSantaHat() : hw === 'beanie' ? buildPom(new Color(this.outfit.helmet)) : hw === 'holiday' ? buildPom(HOLIDAY_RED, HOLIDAY_WHITE) : new BufferGeometry());
    swap([this.face], hw === 'pumpkin' ? buildCarvedFace(false) : new BufferGeometry());
    this.hat.visible = hw === 'santa' || hw === 'beanie' || hw === 'holiday';
    this.face.visible = hw === 'pumpkin';
  }

  /** Solves the pose and moves every part into place. On a board the pose must be a PoseBuffer with its board (see applyBoard). */
  apply(p: PoseDef | PoseBuffer): void {
    if (this.boardMode && 'board' in p && p.board) {
      this.applyBoard(p as PoseBuffer);
      return;
    }
    this.reachError = 0;
    this.ankleError = 0;

    // Rigid core: pelvis, chest (bent at the lower back), head.
    this.pelvisPos.set(p.pelvis[0], p.pelvis[1], p.pelvis[2]);
    this.pelvisQ.setFromEuler(euler.set(-p.pelvisPitch, p.pelvisYaw ?? 0, p.pelvisRoll ?? 0, 'YXZ'));
    this.chestQ
      .copy(this.pelvisQ)
      .multiply(q1.setFromEuler(euler.set(-p.chestPitch, p.chestYaw ?? 0, p.chestRoll ?? 0, 'YXZ')));
    this.headQ.copy(this.chestQ).multiply(q1.setFromEuler(euler.set(-(p.headPitch ?? 0), p.headYaw ?? 0, 0, 'YXZ')));

    place(this.pelvis, this.pelvisPos, this.pelvisQ);
    place(this.torso, this.pelvisPos, this.chestQ);
    const neck = v1.set(0, BODY.spine, 0).applyQuaternion(this.chestQ).add(this.pelvisPos);
    place(this.head, neck, this.headQ);
    this.headCenter.set(0, GOGGLE_Y, 0).applyQuaternion(this.headQ).add(neck);

    // Arms first: shoulder to hand, elbow solved toward the elbow hint.
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const hand = p.hands[i === 0 ? 0 : 1];
      this.shoulders[i]!.set(side * BODY.shoulderWidth, BODY.spine - BODY.shoulderDrop, 0)
        .applyQuaternion(this.chestQ)
        .add(this.pelvisPos);
      this.hands[i]!.set(hand.at[0], hand.at[1], hand.at[2]);
      setHint(hint, hand.elbow ?? DEFAULT_HINTS.elbow[i === 0 ? 0 : 1]);
      this.solveLimb(this.shoulders[i]!, this.hands[i]!, BODY.upperArm, BODY.forearm + BODY.hand, hint, this.elbows[i]!);
      segment(this.upperArms[i]!, this.shoulders[i]!, this.elbows[i]!, hint);
      segment(this.forearms[i]!, this.elbows[i]!, this.hands[i]!, hint);

      // Pole hangs from the hand.
      setHint(v3, hand.pole ?? DEFAULT_HINTS.pole[i === 0 ? 0 : 1]).normalize();
      this.poles[i]!.position.copy(this.hands[i]!);
      this.poles[i]!.quaternion.setFromUnitVectors(DOWN, v3);
    }

    // Then legs: hip to ankle, knee solved toward the knee hint. A grabbed
    // ski is brought to the hand holding it, which sets that ankle.
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const foot = p.feet[i === 0 ? 0 : 1];
      this.hips[i]!.set(side * BODY.hipWidth, -BODY.hipDrop, 0).applyQuaternion(this.pelvisQ).add(this.pelvisPos);
      this.footQs[i]!.setFromEuler(euler.set(foot.pitch ?? 0, foot.yaw ?? 0, foot.roll ?? 0, 'YXZ'));
      const holder = p.hands[0].grab === i ? 0 : p.hands[1].grab === i ? 1 : -1;
      const grip = holder >= 0 ? p.hands[holder === 0 ? 0 : 1].on : undefined;
      this.ankles[i]!.set(foot.ankle[0], foot.ankle[1], foot.ankle[2]);
      if (grip) {
        // Partway into a grab, the ski is partway to the hand.
        ankleForGrip(v1, this.hands[holder]!, grip, this.footQs[i]!);
        this.ankles[i]!.lerp(v1, p.hands[holder === 0 ? 0 : 1].weight ?? 1);
      }

      setHint(hint, foot.knee ?? DEFAULT_HINTS.knee[i === 0 ? 0 : 1]);
      this.solveLimb(this.hips[i]!, this.ankles[i]!, BODY.thigh, BODY.shin, hint, this.knees[i]!);
      segment(this.thighs[i]!, this.hips[i]!, this.knees[i]!, hint);
      segment(this.shins[i]!, this.knees[i]!, this.ankles[i]!, hint);
      place(this.feet[i]!, this.ankles[i]!, this.footQs[i]!);
      this.checkAnkle(i);
    }

    this.feetCenter.addVectors(this.ankles[0]!, this.ankles[1]!).multiplyScalar(0.5);

    place(this.hem.mesh, this.pelvisPos, this.pelvisQ);
    this.hem.fit(this.pelvisPos, this.pelvisQ, this.chestQ, this.hips, this.knees);
  }

  /**
   * A snowboard pose (milestone 22): the same rigid core as apply(), then the
   * board where the pose puts it; a hand holding the board goes to its point
   * on the board (by its weight), and each ankle to its binding, the back one
   * eased out to the pose's own back foot by `board.free`.
   */
  private applyBoard(p: PoseBuffer): void {
    this.reachError = 0;
    this.ankleError = 0;
    this.pelvisPos.set(p.pelvis[0], p.pelvis[1], p.pelvis[2]);
    this.pelvisQ.setFromEuler(euler.set(-p.pelvisPitch, p.pelvisYaw, p.pelvisRoll, 'YXZ'));
    this.chestQ.copy(this.pelvisQ).multiply(q1.setFromEuler(euler.set(-p.chestPitch, p.chestYaw, p.chestRoll, 'YXZ')));
    this.headQ.copy(this.chestQ).multiply(q1.setFromEuler(euler.set(-p.headPitch, p.headYaw, 0, 'YXZ')));
    place(this.pelvis, this.pelvisPos, this.pelvisQ);
    place(this.torso, this.pelvisPos, this.chestQ);
    const neck = v1.set(0, BODY.spine, 0).applyQuaternion(this.chestQ).add(this.pelvisPos);
    place(this.head, neck, this.headQ);
    this.headCenter.set(0, GOGGLE_Y, 0).applyQuaternion(this.headQ).add(neck);

    // The board: yaw, then the nose up or down, then onto an edge.
    const b = p.board;
    this.boardPos.set(b.at[0], b.at[1], b.at[2]);
    this.boardQ.setFromEuler(euler.set(-b.roll, b.yaw, -b.pitch, 'YZX'));
    place(this.board, this.boardPos, this.boardQ);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const hand = p.hands[i === 0 ? 0 : 1];
      this.shoulders[i]!.set(side * BODY.shoulderWidth, BODY.spine - BODY.shoulderDrop, 0)
        .applyQuaternion(this.chestQ)
        .add(this.pelvisPos);
      this.hands[i]!.set(hand.at[0], hand.at[1], hand.at[2]);
      if (hand.boardWeight > 0) {
        v2.set(hand.boardOn[0], hand.boardOn[1], hand.boardOn[2]).applyQuaternion(this.boardQ).add(this.boardPos);
        this.hands[i]!.lerp(v2, Math.min(1, hand.boardWeight));
      }
      setHint(hint, hand.elbow);
      this.solveLimb(this.shoulders[i]!, this.hands[i]!, BODY.upperArm, BODY.forearm + BODY.hand, hint, this.elbows[i]!);
      segment(this.upperArms[i]!, this.shoulders[i]!, this.elbows[i]!, hint);
      segment(this.forearms[i]!, this.elbows[i]!, this.hands[i]!, hint);
    }

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const foot = p.feet[i === 0 ? 0 : 1];
      this.hips[i]!.set(side * BODY.hipWidth, -BODY.hipDrop, 0).applyQuaternion(this.pelvisQ).add(this.pelvisPos);
      const bind = BINDINGS[i === 0 ? 0 : 1];
      this.ankles[i]!.set(bind[0], bind[1], bind[2]).applyQuaternion(this.boardQ).add(this.boardPos);
      this.footQs[i]!.copy(this.boardQ).multiply(q1.setFromAxisAngle(Y_AXIS, BINDING_YAW[i === 0 ? 0 : 1]));
      const free = i === 1 ? Math.min(1, Math.max(0, b.free)) : 0;
      if (free > 0) {
        // Out of its binding: toward where the pose puts the foot.
        this.ankles[i]!.lerp(v2.set(foot.ankle[0], foot.ankle[1], foot.ankle[2]), free);
        this.footQs[i]!.slerp(q1.setFromEuler(euler.set(foot.pitch, foot.yaw, foot.roll, 'YXZ')), free);
      }
      setHint(hint, foot.knee);
      this.solveLimb(this.hips[i]!, this.ankles[i]!, BODY.thigh, BODY.shin, hint, this.knees[i]!);
      segment(this.thighs[i]!, this.hips[i]!, this.knees[i]!, hint);
      segment(this.shins[i]!, this.knees[i]!, this.ankles[i]!, hint);
      place(this.feet[i]!, this.ankles[i]!, this.footQs[i]!);
      this.checkAnkle(i);
    }

    this.feetCenter.addVectors(this.ankles[0]!, this.ankles[1]!).multiplyScalar(0.5);
    place(this.hem.mesh, this.pelvisPos, this.pelvisQ);
    this.hem.fit(this.pelvisPos, this.pelvisQ, this.chestQ, this.hips, this.knees);
  }

  /**
   * Two-bone IK: finds the middle joint between `start` and `target` given
   * the two bone lengths, bending toward `bend`. If the target is out of
   * reach it is pulled in to the limb's full length.
   */
  private solveLimb(start: Vector3, target: Vector3, a: number, b: number, bend: Vector3, outMid: Vector3): void {
    dir.subVectors(target, start);
    const want = dir.length();
    dir.divideScalar(want || 1);
    const d = Math.min(Math.max(want, Math.abs(a - b) + 1e-4), a + b - 1e-4);
    this.reachError = Math.max(this.reachError, want - d);
    target.copy(start).addScaledVector(dir, d);

    const along = (a * a - b * b + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    side.copy(bend).addScaledVector(dir, -bend.dot(dir));
    if (side.lengthSq() < 1e-8) side.set(0, 0, -1).addScaledVector(dir, dir.z);
    side.normalize();
    outMid.copy(start).addScaledVector(dir, along).addScaledVector(side, h);
  }

  /**
   * Flags a foot turned further than a boot allows: the toe should sit
   * roughly square to the shin, on the same side the knee bends toward.
   */
  private checkAnkle(i: number): void {
    const knee = this.knees[i]!;
    const ankle = this.ankles[i]!;
    dir.subVectors(ankle, knee).normalize(); // shin, knee to ankle
    v2.set(0, 0, -1).applyQuaternion(this.footQs[i]!); // toe direction
    const angle = (Math.acos(Math.min(1, Math.max(-1, v2.dot(dir)))) * 180) / Math.PI;
    let error = Math.max(0, ANKLE_MIN - angle, angle - ANKLE_MAX);
    // Which way the knee sticks out of the hip-ankle line is the front of the leg.
    side.addVectors(this.hips[i]!, ankle).multiplyScalar(0.5);
    side.subVectors(knee, side);
    if (side.lengthSq() > 1e-6 && v2.dot(side.normalize()) < -0.25) error = Math.max(error, 90);
    this.ankleError = Math.max(this.ankleError, error);
  }
}

// Scratch objects so posing never allocates.
const euler = new Euler();
const Y_AXIS = new Vector3(0, 1, 0);
const q1 = new Quaternion();
const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const hint = new Vector3();
const dir = new Vector3();
const side = new Vector3();
const basis = new Matrix4();
const xAxis = new Vector3();
const yAxis = new Vector3();
const zAxis = new Vector3();
const skiOffset = new Vector3();

const glowColor = new Color(FIXED.carvedGlow);

/** The outfit's colors as Colors. */
function colors(o: Outfit): Record<'boots' | 'mittens', Color> {
  return { boots: new Color(o.boots), mittens: new Color(o.mittens) };
}

/** The prints in their own colors: the colors, which stand for the garment's base and second color, the trims and the hood's lining. */
const OWN_PRINTS = {
  faded: { colors: FADED_COLORS, base: 1, accent: 4, cuff: FADED_CUFF, pocket: FADED_POCKET, lining: FADED_LINING },
  sweater: { colors: SWEATER_COLORS, base: 0, accent: 1, cuff: SWEATER_CUFF, pocket: SWEATER_POCKET, lining: SWEATER_LINING },
} as const;

/** A garment's pattern and colors, for painting its parts. */
interface Wear {
  pattern: Pattern;
  base: Color;
  accent: Color;
  /** Plaid's darker crossing of both colors. */
  dark: Color;
  /** A painted garment's square at (panel, row, column) (render/wearPanels.ts), or null for a stock pattern. */
  squares: SquareColor | null;
  /** A painted garment's trims in their own colors (render/wearPanels.ts WEAR_TRIMS), null where they keep the garment's. */
  trims: (Color | null)[];
  /** The hood's lining (milestone 37): a lighter shade of the jacket, or So Faded's grey. */
  lining: Color;
}
type SquareColor = (panel: number, row: number, col: number) => Color;

function wear(o: Outfit, garment: Garment): Wear {
  const g = GARMENTS.find((x) => x.id === garment)!;
  let pattern = o[g.pattern];
  // So Faded (milestone 37) and the holiday sweater (the 2026 gift) keep their own colors, whatever the Locker's.
  const own = pattern === 'faded' ? OWN_PRINTS.faded : pattern === 'sweater' ? OWN_PRINTS.sweater : null;
  const base = new Color(own ? own.colors[own.base]! : o[garment]);
  const accent = new Color(own ? own.colors[own.accent]! : o[g.accent]);
  const dark = base.clone().lerp(accent, 0.5).multiplyScalar(0.55);
  let squares: SquareColor | null = null;
  let trims: (Color | null)[] = [];
  const lining = own ? new Color(own.lining) : shade(base, 0.7);
  if (pattern === 'camo' || own) {
    // The generated prints: a shade per square, on a painted garment's faces.
    const shades = printShades(garment, pattern === 'camo' ? 'camo' : (pattern as 'faded' | 'sweater'));
    const colors = own ? own.colors.map((hex) => new Color(hex)) : [base, base.clone().lerp(accent, 0.5), accent, dark];
    const panels = wearPanels(garment);
    const at = wearOffsets(garment);
    squares = (panel, row, col) => colors[shades[at[panel]! + row * panels[panel]!.cols + col]!] ?? base;
    if (own) trims = [new Color(own.cuff), new Color(own.pocket)];
  } else if (isCustomPattern(pattern)) {
    // A custom slot with no squares (never painted, or not loaded: the pose gallery) is plain.
    const art = wearArt(garment, pattern);
    if (art) {
      const palette = art.colors.map((hex) => new Color(hex));
      const panels = wearPanels(garment);
      const at = wearOffsets(garment);
      squares = (panel, row, col) => {
        const p = panels[panel]!;
        return palette[art.cells[at[panel]! + row * p.cols + col]!] ?? base;
      };
      trims = art.trims.map((t) => palette[t] ?? null);
    } else pattern = 'plain';
  }
  return { pattern, base, accent, dark, squares, trims, lining };
}

/**
 * Where a part of a garment takes the second color, in the part's own frame
 * (each part decides: stripes round the chest, blocks on the shoulders...).
 * `grid` is the part's prism of faces, so plaid's bands are whole columns
 * and rows of it; parts without one (the round joints) get plaid's bands by
 * distance instead, `radius` turning the angle round them into meters.
 */
interface Panel {
  stripe?: (c: Vector3) => boolean;
  block?: (c: Vector3) => boolean;
  grid?: Grid;
  radius?: number;
  /** A painted garment: where this part's faces find their squares. */
  squares?: Squares;
}

/**
 * Where a part's faces take a painted garment's squares: the panel, the
 * part's prism of faces (`rows` of them from its `y0`), which panel row a
 * mesh row is (`row`, from the part's own first row) and which panel column
 * a mesh column is (`col`, see unroll). A round joint passes its part's
 * grid for the column and a `row` that ignores its argument. Painted, every
 * face of plaid's prism is split WEAR_SPLIT × WEAR_SPLIT on its own plane
 * (splitPrism), so these grids and rows are the split ones (fine).
 */
interface Squares {
  panel: number;
  grid: Grid;
  rows: number;
  row: (r: number) => number;
  col: (m: number) => number;
}

/**
 * A part's mesh columns (`sides` of them, counted from CylinderGeometry's
 * start like gridColumn) unrolled onto a panel's, its front in the middle
 * and the skier's right on the left (as seen from the front). `front` is the
 * column edge nearest the part's front in the riding stance; `dir` is -1
 * where the angle runs toward the skier's right (the torso and the pelvis,
 * in the body's own frame) and 1 where it runs toward the left (the limbs:
 * a segment's frame is turned over, its y down the bone). The fronts were
 * measured on the rig in STANCE (the upper arms 155° round, the forearms
 * 124°, the legs 11°); left and right mirror each other.
 */
function unroll(sides: number, front: number, dir: 1 | -1): (m: number) => number {
  const half = sides / 2;
  return (m) => {
    const e = dir > 0 ? m - front + half : front - m - 1 + half;
    return ((e % sides) + sides) % sides;
  };
}
/** The torso's 18 columns (LOWER_SEGMENTS, declared further down, so the number is written out). */
const F = WEAR_SPLIT;
const TORSO_COLS = unroll(18 * F, 0, -1);
const SEAT_COLS = unroll(12 * F, 0, -1);
const LEG_COLS = unroll(12 * F, 0, 1);
/** The sleeves' fronts, by side (index 0 the left arm). */
const UPPER_ARM_COLS = [unroll(10 * F, -4 * F, 1), unroll(10 * F, 4 * F, 1)] as const;
const FOREARM_COLS = [unroll(10 * F, -3 * F, 1), unroll(10 * F, 3 * F, 1)] as const;

/** A part's coarse grid split for a painted garment: WEAR_SPLIT times the columns and rows. */
function fineGrid(g: Grid): Grid {
  return { ...g, sides: g.sides * F, row: g.row / F };
}

/**
 * A garment part's prism: plaid's (prism) unless the garment is painted,
 * when every face is split WEAR_SPLIT × WEAR_SPLIT on its own plane, so the
 * silhouette and the flat shading stay exactly the same.
 */
function garmentPrism(w: Wear, r0: number, r1: number, length: number, sides: number, rows = 1, turn = 0): BufferGeometry {
  return w.squares ? splitPrism(r0, r1, length, sides, rows, turn) : prism(r0, r1, length, sides, rows, turn);
}

/**
 * A prism with WEAR_SPLIT times the sides and rows whose in-between corners
 * are pulled onto the coarse prism's faces: a corner between two coarse
 * corners (round the side) moves in to the straight edge between them, so
 * each coarse face is cut into flat pieces on its own plane (and the caps
 * keep the coarse outline). The rows already lie on the faces: the sides of
 * a prism are straight from bottom to top.
 */
function splitPrism(r0: number, r1: number, length: number, sides: number, rows: number, turn: number): BufferGeometry {
  const g = prism(r0, r1, length, sides * F, rows * F, turn);
  const pos = g.getAttribute('position');
  const step = (Math.PI * 2) / (sides * F);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-9) continue;
    const k = Math.round((Math.atan2(x, z) - turn) / step);
    const off = ((k % F) + F) % F;
    if (off === 0) continue;
    // Its share of the way from one coarse corner to the next, and the straight edge between them there.
    const a = (k - off) * step;
    const t = off / F;
    const ax = Math.sin(a + turn) * r;
    const az = Math.cos(a + turn) * r;
    const bx = Math.sin(a + turn + F * step) * r;
    const bz = Math.cos(a + turn + F * step) * r;
    pos.setXYZ(i, ax + (bx - ax) * t, pos.getY(i), az + (bz - az) * t);
  }
  return g;
}

/**
 * A prism's faces: `sides` columns (even, so the check meets itself round
 * the back), rows `row` m tall from height `y0`, its depth squashed by
 * `depth` (undone to find the column).
 */
interface Grid {
  sides: number;
  y0: number;
  row: number;
  depth?: number;
}

/** The garment's paint for one part: a single color when plain, else per face. */
function cloth(w: Wear, panel: Panel): Color | FaceColor {
  const { stripe, block } = panel;
  switch (w.pattern) {
    case 'plain':
      return w.base;
    case 'stripes':
      return stripe ? (c) => (stripe(c) ? w.accent : w.base) : w.base;
    case 'blocks':
      return block ? (c) => (block(c) ? w.accent : w.base) : w.base;
    case 'plaid': {
      const g = panel.grid;
      if (g) return (c) => plaidCell(w, gridColumn(c, g), Math.floor((c.y - g.y0) / g.row + 1e-6));
      const r = panel.radius ?? 0.08;
      return (c) => plaidCell(w, Math.floor((around(c) * r) / PLAID_BAND), Math.floor(c.y / PLAID_ROW));
    }
    default: {
      // Painted: each face takes its square.
      const s = panel.squares;
      const square = w.squares;
      if (!s || !square) return w.base;
      return (c) => {
        const r = Math.min(s.rows - 1, Math.max(0, Math.floor((c.y - s.grid.y0) / s.grid.row + 1e-6)));
        return square(s.panel, s.row(r), s.col(gridColumn(c, s.grid)));
      };
    }
  }
}

/**
 * Gives a pair of meshes (index 0 left, 1 right) their geometry: one shared,
 * or one each when `each` (a stripe down the outside, a painted garment),
 * freeing the old ones.
 */
function setPairs(meshes: readonly Mesh[], each: boolean, build: (side: number) => BufferGeometry): void {
  const old = new Set(meshes.map((m) => m.geometry));
  if (each) meshes.forEach((m, i) => (m.geometry = build(i === 0 ? -1 : 1)));
  else {
    const shared = build(0);
    for (const m of meshes) m.geometry = shared;
  }
  for (const g of old) g.dispose();
}

/**
 * How many rows a garment part of `length` m is cut into: plaid's bands are
 * a row tall (kept coarse: the skier's triangle budget), else one.
 */
function rows(w: Wear, length: number): number {
  return cutLikePlaid(w) ? Math.max(1, Math.round(length / PLAID_ROW)) : 1;
}

/** Plaid's faces: plaid itself and a painted garment (each of its squares is one of them). */
function cutLikePlaid(w: Wear): boolean {
  return w.pattern === 'plaid' || w.squares !== null;
}
/** About how tall (m) a row of plaid is; the round joints use it, and PLAID_BAND across. */
const PLAID_ROW = 0.095;
const PLAID_BAND = 0.065;

/** Sides for a prism of `n` sides: plaid needs an even count, so its check meets itself round the back. */
function sidesFor(w: Wear, n: number): number {
  return cutLikePlaid(w) && n % 2 === 1 ? n + 1 : n;
}

/** Which column of `g`'s faces `c` lies in (CylinderGeometry's corners, unturned). */
function gridColumn(c: Vector3, g: Grid): number {
  const a = Math.atan2(c.x, -c.z / (g.depth ?? 1));
  return Math.floor((((a % TAU) + TAU) % TAU) / (TAU / g.sides) + 1e-6);
}
const TAU = Math.PI * 2;

/** Angle round the vertical axis from straight ahead (-Z), as the helmet and goggles measure it. */
function around(c: Vector3): number {
  return Math.atan2(c.x, -c.z);
}

/** A check: every other column and every other row a band of the second color, darker where they cross. */
function plaidCell(w: Wear, column: number, row: number): Color {
  const across = (((column % 2) + 2) % 2) === 0;
  const down = (((row % 2) + 2) % 2) === 0;
  return across && down ? w.dark : across || down ? w.accent : w.base;
}

/** Gives `meshes` (which share one geometry) a new geometry, freeing the old one (and its morph targets: a cambered ski's feet have one). */
function swap(meshes: readonly Mesh[], geometry: BufferGeometry): void {
  meshes[0]?.geometry.dispose();
  for (const m of meshes) {
    m.geometry = geometry;
    if (geometry.morphAttributes.position) m.updateMorphTargets();
    else {
      delete m.morphTargetInfluences;
      delete m.morphTargetDictionary;
    }
  }
}

function place(mesh: Mesh, position: Vector3, quaternion: Quaternion): void {
  mesh.position.copy(position);
  mesh.quaternion.copy(quaternion);
}

/** Points a segment mesh (built along +Y from its origin) from `a` to `b`, its front toward `front`. */
function segment(mesh: Mesh, a: Vector3, b: Vector3, front: Vector3): void {
  yAxis.subVectors(b, a).normalize();
  zAxis.copy(front).addScaledVector(yAxis, -front.dot(yAxis));
  if (zAxis.lengthSq() < 1e-8) zAxis.set(0, 0, -1).addScaledVector(yAxis, yAxis.z);
  zAxis.normalize().negate(); // the mesh's -Z faces the front
  xAxis.crossVectors(yAxis, zAxis);
  basis.makeBasis(xAxis, yAxis, zAxis);
  mesh.position.copy(a);
  mesh.quaternion.setFromRotationMatrix(basis);
}

function setHint(out: Vector3, v: Vec3): Vector3 {
  return out.set(v[0], v[1], v[2]);
}

/** Where the ankle must be for the ski point `grip` (ski space) to sit at `hand`. */
function ankleForGrip(out: Vector3, hand: Vector3, grip: Vec3, footQ: Quaternion): Vector3 {
  skiOffset.set(grip[0], grip[1] - BODY.ankleHeight, grip[2] - BODY.ankleBack).applyQuaternion(footQ);
  return out.copy(hand).sub(skiOffset);
}

// ---------------------------------------------------------------------------
// Geometry. Every part is non-indexed with a per-vertex color, so the pieces
// of one rigid part merge into a single mesh whatever their colors.

type FaceColor = (centroid: Vector3, normal: Vector3) => Color;

const fa = new Vector3();
const fb = new Vector3();
const fc = new Vector3();
const centroid = new Vector3();
const faceNormal = new Vector3();

/** Colors a geometry: one color, or per face from its centroid and normal. */
function paint(geometry: BufferGeometry, color: Color | string | FaceColor): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  const rgb = new Float32Array(pos.count * 3);
  const fixed = typeof color === 'function' ? null : typeof color === 'string' ? new Color(color) : color;
  for (let i = 0; i < pos.count; i += 3) {
    let c = fixed;
    if (!c) {
      fa.fromBufferAttribute(pos, i);
      fb.fromBufferAttribute(pos, i + 1);
      fc.fromBufferAttribute(pos, i + 2);
      centroid.copy(fa).add(fb).add(fc).divideScalar(3);
      faceNormal.subVectors(fc, fb).cross(fa.sub(fb)).normalize();
      c = (color as FaceColor)(centroid, faceNormal);
    }
    for (let k = 0; k < 3; k++) {
      rgb[(i + k) * 3] = c.r;
      rgb[(i + k) * 3 + 1] = c.g;
      rgb[(i + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new BufferAttribute(rgb, 3));
  return g;
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Skier: could not merge part geometries');
  merged.computeBoundingSphere();
  return merged;
}

function shade(color: Color, amount: number): Color {
  return color.clone().multiplyScalar(amount);
}

/**
 * A tapered prism from y = 0 (radius `r0`) to y = `length` (radius `r1`),
 * in `rows` rows of faces, its corners turned `turn` rad round from the default.
 */
function prism(r0: number, r1: number, length: number, sides: number, rows = 1, turn = 0): BufferGeometry {
  return new CylinderGeometry(r1, r0, length, sides, rows, false, turn).translate(0, length / 2, 0);
}

/** Turns a 12-sided pant leg so a face looks straight out to each side (for a side stripe). */
const SIDE_FACE = Math.PI / 2 - Math.PI / 12;

/** Whether `c` is on the face looking out to the `side` (-1 left, 1 right; +X) of the part. */
function onSide(c: Vector3, side: number): boolean {
  return Math.abs(wrapAngle(around(c) - (side * Math.PI) / 2)) < 0.2;
}

type AngleFn = (a: number) => number;
type Point = readonly [number, number, number];

/**
 * A thick curved panel wrapped around the vertical axis, like goggles or a
 * helmet trim. Angle 0 is straight ahead (-Z). Inner and outer radius and
 * the top and bottom edges can all change with the angle.
 */
function curvedPanel(
  ri: AngleFn,
  ro: AngleFn,
  top: AngleFn,
  bottom: AngleFn,
  a0: number,
  a1: number,
  segments: number,
): BufferGeometry {
  const pos: number[] = [];
  const at = (r: number, a: number, y: number): Point => [r * Math.sin(a), y, -r * Math.cos(a)];
  // Two triangles p-q-r and p-r-s, wound so the face points out of the panel.
  const quad = (p: Point, q: Point, r: Point, s: Point): void => {
    pos.push(...p, ...q, ...r, ...p, ...r, ...s);
  };
  const corners = (a: number): Point[] => [
    at(ri(a), a, bottom(a)),
    at(ri(a), a, top(a)),
    at(ro(a), a, bottom(a)),
    at(ro(a), a, top(a)),
  ];
  for (let i = 0; i < segments; i++) {
    const [ia0, ia1, oa0, oa1] = corners(a0 + ((a1 - a0) * i) / segments) as [Point, Point, Point, Point];
    const [ib0, ib1, ob0, ob1] = corners(a0 + ((a1 - a0) * (i + 1)) / segments) as [Point, Point, Point, Point];
    quad(oa0, oa1, ob1, ob0); // outside
    quad(ia0, ib0, ib1, ia1); // inside
    quad(ia1, ib1, ob1, oa1); // top edge
    quad(ia0, oa0, ob0, ib0); // bottom edge
    if (i === 0) quad(ia0, ia1, oa1, oa0);
    if (i === segments - 1) quad(ib0, ob0, ob1, ib1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const constant =
  (v: number): AngleFn =>
  () =>
    v;

/** The seat of the pants; striped pants carry their side stripes down over the hips. */
function buildPelvis(pants: Wear): BufferGeometry {
  const turn = pants.pattern === 'stripes' ? SIDE_FACE : 0;
  const n = rows(pants, 0.2);
  const grid = { sides: 12, y0: -0.13, row: 0.2 / n, depth: 0.72 };
  const paintIt = cloth(pants, { stripe: (c) => onSide(c, -1) || onSide(c, 1), grid, squares: { panel: SEAT_PANEL, grid: fineGrid(grid), rows: n * F, row: (r) => n * F - 1 - r, col: SEAT_COLS } });
  return paint(garmentPrism(pants, 0.145, 0.165, 0.2, 12, n, turn).translate(0, -0.13, 0).scale(1, 1, 0.72), paintIt);
}

/**
 * Upper jacket, from the belly up: a straight shell, a touch narrower at the
 * waist, with a high collar, the hood rolled down behind the neck (unless
 * it's up: see buildHood), a zip and a chest pocket. Below the belly the
 * jacket is a JacketLower. Stripes are two bands round the chest; blocks
 * color the shoulders.
 */
function buildTorso(w: Wear, hoodUp: boolean, o: Outfit): BufferGeometry {
  const jacket = w.base;
  const dark = shade(jacket, 0.78);
  // Milestone 37: the chest pocket takes the jacket's pocket trim when it has one.
  const pocket = w.trims[POCKETS] ?? dark;
  const shell = BODY.spine - TORSO_BOTTOM;
  // Stripes and blocks need the shell cut into rows; the bands are whole rows.
  const shellRows = w.pattern === 'stripes' ? CHEST_ROWS : w.pattern === 'blocks' ? YOKE_ROWS : rows(w, shell);
  const row = (c: Vector3, n: number): number => Math.floor(((c.y - TORSO_BOTTOM) / shell) * n);
  // Rows from the waist seam, as the lower jacket's, so plaid carries on across it.
  const grid = { sides: LOWER_SEGMENTS, y0: TORSO_BOTTOM, row: shell / shellRows, depth: JACKET.depth };
  // Painted: the body panel's top rows, the chest's top row first.
  const squares = { panel: BODY_PANEL, grid: fineGrid(grid), rows: shellRows * F, row: (r: number) => shellRows * F - 1 - r, col: TORSO_COLS };
  const body = cloth(w, {
    stripe: (c) => CHEST_STRIPES.includes(row(c, CHEST_ROWS)),
    block: (c) => row(c, YOKE_ROWS) === YOKE_ROWS - 1,
    grid,
    squares,
  });
  const parts = [
    // As many sides as the lower jacket, corner for corner, so the two meet flush.
    paint(garmentPrism(w, JACKET.waist, JACKET.chest, shell, LOWER_SEGMENTS, shellRows).translate(0, TORSO_BOTTOM, 0).scale(1, 1, JACKET.depth), body),
    paint(prism(0.116, 0.106, 0.09, 12).translate(0, 0.49, 0.008).scale(1, 1, 0.95), jacket),
    paint(new BoxGeometry(0.014, 0.21, 0.012).translate(0, 0.405, -0.155), FIXED.zip),
    paint(new BoxGeometry(0.11, 0.085, 0.012).translate(-0.11, 0.38, -0.15), pocket),
    // Drawcord toggles hanging from the collar.
    paint(new BoxGeometry(0.012, 0.022, 0.012).translate(-0.03, 0.47, -0.118), FIXED.zip),
    paint(new BoxGeometry(0.012, 0.022, 0.012).translate(0.03, 0.47, -0.118), FIXED.zip),
  ];
  if (w.pattern === 'faded') {
    // So Faded: two chest pockets, each with a zip down its inner edge.
    parts.push(paint(new BoxGeometry(0.11, 0.085, 0.012).translate(0.11, 0.38, -0.15), pocket));
    for (const s of [-1, 1]) parts.push(paint(new BoxGeometry(0.008, 0.08, 0.004).translate(s * 0.062, 0.38, -0.157), FIXED.zip));
  }
  if (!hoodUp) parts.push(paint(new SphereGeometry(0.135, 12, 8).scale(1.25, 0.6, 0.75).translate(0, 0.53, 0.135), dark));
  if (o.pack) parts.push(...buildPack(o));
  // The shoulders take the body's top row (by their column round the chest).
  const shoulder = w.pattern === 'blocks' ? w.accent : cloth(w, { radius: 0.1, squares: { ...squares, row: () => 0 } });
  for (const s of [-1, 1]) {
    parts.push(paint(new IcosahedronGeometry(0.1, 1).translate(s * BODY.shoulderWidth, BODY.spine - BODY.shoulderDrop, 0), shoulder));
  }
  return merge(parts);
}

/**
 * The avy pack (milestone 37, reworked after Case's first look: "make it
 * longer", shaped after a slim backcountry pack like his), in the chest's
 * frame (+Z behind, +X the skier's left). A tall soft body with a rounded
 * top (a lathe, scaled to `width` by `depth`), from `bottom` (down over the
 * small of the back) to `top`, its face against the jacket at `front`: the
 * main color above a bottom panel in the second color, a curved zip across
 * the goggle pocket at the top, two straps across the back for carrying a
 * board (with buckles), the main zip down each side and a haul loop. The
 * padded shoulder straps run over the shoulders (`strapX` out from the
 * middle) and down the chest, closing in toward `strapLow`, with a sternum
 * strap, and a thin waist belt runs from the bottom corners round the hips.
 */
const PACK = {
  width: 0.29,
  depth: 0.12,
  bottom: 0.02,
  top: 0.5,
  front: 0.164,
  /** Lathe columns round the body. */
  sides: 10,
  /** The bottom panel's share of the height, and the straps' heights across the back (shares of the height). */
  panel: 0.26,
  straps: [0.34, 0.64],
  /** The goggle pocket's zip: its height (share) and half its arc (rad from the middle of the back). */
  goggleZip: 0.86,
  goggleArc: 0.95,
  /** The shoulder straps: where the padded part ends down the chest (x out from the middle, height), its width and thickness; the sternum strap's height. */
  strapLow: 0.104,
  /** Kept above the lower jacket's top ring (0.33 m: below it the thighs push the jacket out in a crouch or tuck), as is the webbing. */
  strapBottom: 0.355,
  strapW: 0.05,
  strapT: 0.016,
  sternumY: 0.41,
};
/** The webbing: the board straps, sternum strap and waist belt. */
const PACK_WEBBING = '#1d1f23';
/** How far the pack stands off the back (the dev model slung there moves out by this: devPowers.ts). */
export const PACK_DEPTH = PACK.depth;

/**
 * The body's profile, from the middle of the bottom out, up the side and
 * round over the top: radius (1 the full half-width and half-depth) and
 * height (0 the bottom, 1 the top).
 */
const PACK_PROFILE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.86, 0],
  [0.97, 0.03],
  [1, 0.1],
  [1, 0.62],
  [0.97, 0.8],
  [0.88, 0.9],
  [0.68, 0.97],
  [0.36, 1],
  [0, 1],
];

/** A band hugging the body's back between heights a and b (shares), `out` past its surface, `arc` rad each side of the middle. */
function packBand(a: number, b: number, out: number, arc: number): BufferGeometry {
  const P = PACK;
  const h = P.top - P.bottom;
  const radius = (t: number): number => {
    for (let i = 1; i < PACK_PROFILE.length; i++) {
      const [r1, t1] = PACK_PROFILE[i]!;
      const [r0, t0] = PACK_PROFILE[i - 1]!;
      if (t <= t1 && t1 > t0) return r0 + ((r1 - r0) * (t - t0)) / (t1 - t0);
    }
    return 0;
  };
  const steps = b - a > 0.2 ? 4 : 1;
  const pts: Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = a + ((b - a) * i) / steps;
    pts.push(new Vector2(radius(t) + out, P.bottom + t * h));
  }
  return new LatheGeometry(pts, 6, -arc, 2 * arc).scale(P.width / 2, 1, P.depth / 2).translate(0, 0, P.front + P.depth / 2);
}

function buildPack(o: Outfit): BufferGeometry[] {
  const main = new Color(o.packColor);
  const second = new Color(o.packAccent);
  const P = PACK;
  const h = P.top - P.bottom;
  const z = P.front + P.depth / 2;
  const y = (t: number): number => P.bottom + t * h;
  const profile = PACK_PROFILE.map(([r, t]) => new Vector2(r, y(t)));
  const parts = [
    // The body, and its bottom panel in the second color.
    paint(new LatheGeometry(profile, P.sides).scale(P.width / 2, 1, P.depth / 2).translate(0, 0, z), main),
    paint(packBand(0.004, P.panel, 0.03, 1.75), second),
    // The goggle pocket's curved zip across the top, and a haul loop over it.
    paint(packBand(P.goggleZip - 0.012, P.goggleZip + 0.012, 0.045, P.goggleArc), FIXED.zip),
    paint(new BoxGeometry(0.05, 0.022, 0.012).translate(0, y(1) + 0.008, P.front + 0.02), PACK_WEBBING),
  ];
  // The board straps across the back, each with a buckle off the middle.
  for (const t of P.straps) {
    parts.push(paint(packBand(t - 0.035, t + 0.035, 0.06, 1.2), PACK_WEBBING));
    parts.push(paint(new BoxGeometry(0.042, 0.04, 0.014).translate(0.045, y(t), P.front + P.depth + 0.008), FIXED.zip));
  }
  // Pockets on the chest the straps must clear: the left chest pocket (-X) always, So Faded's second on +X.
  const pocketed = (s: number): boolean => s < 0 || o.jacketPattern === 'faded';
  const sternum: number[] = [];
  for (const s of [-1, 1]) {
    parts.push(
      // The main zip down the side.
      paint(new BoxGeometry(0.006, h * 0.72, 0.008).translate(s * (P.width / 2 + 0.002), y(0.46), z), FIXED.zip),
      // The waist belt's ends, stowed flat on the side by the bottom corner.
      paint(new BoxGeometry(0.008, 0.026, 0.08).translate(s * (P.width / 2 + 0.004), y(0.07), z - 0.01), PACK_WEBBING),
    );
    const strap = shoulderStrap(s, pocketed(s));
    parts.push(paint(ribbon(strap.padded, P.strapW, P.strapT), second), paint(ribbon(strap.webbing, 0.022, 0.008), PACK_WEBBING));
    sternum.push(strap.sternumZ);
  }
  // The sternum strap and its buckle, in front of both straps.
  const sz = Math.min(...sternum) - 0.005;
  parts.push(
    paint(new BoxGeometry(2 * P.strapLow + 0.02, 0.014, 0.008).translate(0, P.sternumY, sz), PACK_WEBBING),
    paint(new BoxGeometry(0.032, 0.024, 0.012).translate(0, P.sternumY, sz - 0.004), FIXED.zip),
  );
  return parts;
}

/** A point on the jacket's chest shell at (x, y), front (-Z) or back, `out` m off it (the shell's waist-to-chest ellipse, JACKET). */
function jacketZ(x: number, y: number, front: boolean, out: number): number {
  const t = Math.min(1, Math.max(0, (y - TORSO_BOTTOM) / (BODY.spine - TORSO_BOTTOM)));
  const a = JACKET.waist + (JACKET.chest - JACKET.waist) * t;
  const b = a * JACKET.depth;
  const z = b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2)) + out;
  return front ? -z : z;
}

interface RibbonPoint {
  p: Vector3;
  /** Which way the strap's thickness goes (away from the body). */
  out: Vector3;
}

/**
 * A pack's shoulder strap on side `s` (+1 the skier's left), as ribbon
 * points on the body's surface: the padded part out of the pack's face near
 * its top, up the back, over the shoulder (outside the collar, over the
 * shoulder cap), down the chest (in front of a chest pocket when
 * `pocketed`) to `strapBottom`; then the webbing from under its end round
 * the ribs under the arm, back to the pack's side, as a real pack's lower
 * strap.
 */
function shoulderStrap(s: number, pocketed: boolean): { padded: RibbonPoint[]; webbing: RibbonPoint[]; sternumZ: number } {
  const P = PACK;
  // Off the jacket, and points close enough that the straight pieces between them don't cut into its curve.
  const m = 0.005;
  const pt = (x: number, yy: number, zz: number, ox: number, oy: number, oz: number): RibbonPoint => ({ p: new Vector3(s * x, yy, zz), out: new Vector3(s * ox, oy, oz) });
  // In front of the pocket (its face 0.156 m forward, 0.3375 to 0.4225 m up) where it has one.
  const front = (x: number, yy: number): number => {
    const z = jacketZ(x, yy, true, m);
    return pocketed && yy > 0.325 && yy < 0.435 ? Math.min(z, -0.16) : z;
  };
  // On the shell at (x, yy), facing along its surface (so a flat strap's inner edge doesn't sink into the curve), tipped up by `up`.
  const on = (x: number, yy: number, isFront: boolean, up = 0, extra = 0): RibbonPoint => {
    const zz = isFront ? front(x, yy) - extra : jacketZ(x, yy, false, m + extra);
    const tt = Math.min(1, Math.max(0, (yy - TORSO_BOTTOM) / (BODY.spine - TORSO_BOTTOM)));
    const a = JACKET.waist + (JACKET.chest - JACKET.waist) * tt;
    const b = a * JACKET.depth;
    const clamped = isFront && zz < jacketZ(x, yy, true, m) - 0.001;
    const n = clamped ? new Vector3(0, 0, -1) : new Vector3(x / (a * a), 0, zz / (b * b)).normalize();
    return pt(x, yy, zz, n.x, up, n.z);
  };
  const padded = [
    on(0.07, 0.36, false),
    on(0.085, 0.44, false, 0.15),
    on(0.105, 0.505, false, 0.5),
    // Over the chest shell's top edge at the back, then its top.
    on(0.112, 0.527, false, 1, 0.005),
    pt(0.125, 0.536, 0.095, 0, 1, 0.6),
    pt(0.135, 0.542, 0, 0, 1, 0),
    pt(0.13, 0.534, -0.1, 0, 1, -0.6),
    on(0.126, 0.527, true, 1, 0.003),
    on(0.122, 0.5, true, 0.4),
    on(0.114, 0.44, true, 0.05),
    on(0.108, 0.38, true),
    on(P.strapLow, P.strapBottom, true),
  ];
  // The webbing: from under the padded end, round the ribs (angle from straight ahead) to the pack's side,
  // over the chest pocket's corner where there is one, all above the lower jacket's reach.
  const webbing: RibbonPoint[] = [];
  const wy = P.strapBottom - 0.003;
  const t = (wy - TORSO_BOTTOM) / (BODY.spine - TORSO_BOTTOM);
  const a = JACKET.waist + (JACKET.chest - JACKET.waist) * t + m;
  const b = (a - m) * JACKET.depth + m;
  const start = Math.asin(P.strapLow / a);
  const end = 2.05;
  const last = padded[padded.length - 1]!.p;
  webbing.push(pt(P.strapLow, P.strapBottom + 0.015, last.z + 0.002, 0, 0, -1));
  const steps = Math.ceil((end - start) / 0.12);
  for (let i = 1; i <= steps; i++) {
    const phi = start + ((end - start) * i) / steps;
    const x = a * Math.sin(phi);
    let zz = -b * Math.cos(phi);
    // In front of the pocket (to 0.165 m out, face 0.156 m forward).
    if (pocketed && x < 0.178) zz = Math.min(zz, -0.161);
    webbing.push(pt(x, wy - (0.006 * i) / steps, zz, Math.sin(phi), 0, -Math.cos(phi)));
  }
  webbing.push(pt(P.width / 2 + 0.002, wy - 0.006, P.front + 0.035, 1, 0, 0));
  const sternumZ = front(P.strapLow + 0.005, P.sternumY) - P.strapT;
  return { padded, webbing, sternumZ };
}

/**
 * A flat strap swept along `points`, `width` across and `thick` out from
 * each point toward its `out`: four faces and the two ends, each wound to
 * face out of the strap.
 */
function ribbon(points: readonly RibbonPoint[], width: number, thick: number): BufferGeometry {
  const t = new Vector3();
  const o = new Vector3();
  const side = new Vector3();
  const sections = points.map(({ p, out }, i) => {
    const a = points[Math.max(0, i - 1)]!.p;
    const b = points[Math.min(points.length - 1, i + 1)]!.p;
    t.subVectors(b, a).normalize();
    o.copy(out).addScaledVector(t, -out.dot(t)).normalize();
    side.crossVectors(t, o).normalize().multiplyScalar(width / 2);
    const lift = o.clone().multiplyScalar(thick);
    const c0 = p.clone().sub(side);
    const c1 = p.clone().add(side);
    return { corners: [c0, c1, c1.clone().add(lift), c0.clone().add(lift)], middle: p.clone().addScaledVector(o, thick / 2) };
  });
  const pos: number[] = [];
  const away = new Vector3();
  for (let i = 1; i < sections.length; i++) {
    const s0 = sections[i - 1]!;
    const s1 = sections[i]!;
    for (let k = 0; k < 4; k++) {
      const a0 = s0.corners[k]!;
      const a1 = s0.corners[(k + 1) % 4]!;
      const b0 = s1.corners[k]!;
      const b1 = s1.corners[(k + 1) % 4]!;
      away.copy(a0).add(a1).add(b0).add(b1).multiplyScalar(0.25).sub(s0.middle).add(s1.middle.clone().sub(s0.middle).multiplyScalar(-0.5));
      pos.push(...outward(a0, a1, b1, away), ...outward(a0, b1, b0, away));
    }
  }
  // The ends.
  for (const [i, j] of [[0, 1], [sections.length - 1, sections.length - 2]] as const) {
    const c = sections[i]!.corners;
    away.subVectors(sections[i]!.middle, sections[j]!.middle);
    pos.push(...outward(c[0]!, c[1]!, c[2]!, away), ...outward(c[0]!, c[2]!, c[3]!, away));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The chest shell's rows for stripes, and which rows are stripes (from the waist up); blocks color the top of YOKE_ROWS. */
const CHEST_ROWS = 5;
const CHEST_STRIPES = [1, 3];
const YOKE_ROWS = 3;

/** Height (chest frame) where the rigid upper jacket ends and the rebuilt lower jacket takes over. */
const TORSO_BOTTOM = 0.3;
/** A roomy freeski shell: radius at the waist seam and the chest, and its front-to-back depth. */
const JACKET = { waist: 0.226, chest: 0.242, depth: 0.68 };

// Lower jacket: rings of points from inside the upper jacket, down past the
// waist to a straight hem that drops a little lower at the back, then
// turned under. The top rings follow the chest, the rest the hips. Angle 0
// is the front.
const LOWER_SEGMENTS = 18;
// Long, to the top of the thighs, and a little longer at the back.
const hemLow = (a: number): number => -0.245 - 0.06 * ((1 - Math.cos(a)) / 2) ** 1.5;
interface LowerRing {
  /**
   * How much of the chest's bend (relative to the hips) the ring follows:
   * 1 moves with the chest, 0 with the hips. Easing from one to the other
   * down the waist bends the jacket there, so a deep bend doesn't fold the
   * back of it in and let the hips show through.
   */
  bend: number;
  /** Kept out of the thighs. */
  push: boolean;
  /** Height, radius and front-to-back depth at angle a (see ringAt). */
  at: (a: number) => Float64Array;
}
/** Where every ring's `at` writes its answer, so fitting the jacket every pose never allocates. */
const RING_AT = new Float64Array(3);
function ringAt(y: number, r: number, depth: number): Float64Array {
  RING_AT[0] = y;
  RING_AT[1] = r;
  RING_AT[2] = depth;
  return RING_AT;
}
/** Height `f` of the way from the waist ring down to the band above the hem, where the thighs leave the jacket. */
const waist = (a: number, f: number): number => -0.01 + (hemLow(a) + 0.042) * f;
const LOWER_RINGS: readonly LowerRing[] = [
  // Tucked inside the upper jacket, then flush with its bottom edge
  // (TORSO_BOTTOM), so the seam neither shows a step nor flickers.
  { bend: 1, push: false, at: () => ringAt(0.33, JACKET.waist - 0.015, JACKET.depth - 0.04) },
  { bend: 1, push: true, at: () => ringAt(TORSO_BOTTOM - 0.004, JACKET.waist, JACKET.depth) },
  { bend: 1, push: true, at: () => ringAt(0.25, JACKET.waist, JACKET.depth) },
  { bend: 0.7, push: true, at: () => ringAt(0.12, 0.226, 0.69) },
  { bend: 0.3, push: true, at: () => ringAt(-0.01, 0.227, 0.71) },
  // Close together here, so the jacket can follow a thigh swinging out under it.
  // Flaring a little toward the hem, so it hangs loose.
  { bend: 0.1, push: true, at: (a) => ringAt(waist(a, 1 / 3), 0.232, 0.72) },
  { bend: 0, push: true, at: (a) => ringAt(waist(a, 2 / 3), 0.238, 0.73) },
  { bend: 0, push: true, at: (a) => ringAt(hemLow(a) + 0.032, 0.243, 0.74) },
  { bend: 0, push: true, at: (a) => ringAt(hemLow(a), 0.245, 0.74) },
  { bend: 0, push: true, at: (a) => ringAt(hemLow(a) + 0.008, 0.228, 0.72) },
];
/** Rings the zip runs between (it carries on up the upper jacket), and its half-width. */
const ZIP_FIRST = 1;
const ZIP_LAST = 8;
const ZIP_HALF = 0.007;
/**
 * Each ring's points at the angles fit() uses, worked out once: height,
 * radius, depth, sine and cosine (RING_FIELDS) for each of its segments, then
 * the zip's two sides. Calling `at` for every point every pose boxed each
 * number it passed and returned (about 5 kB a frame a rider), which milestone
 * 27's other riders multiplied. The same arithmetic, so the same points.
 */
const RING_FIELDS = 5;
const RING_SLOTS = LOWER_SEGMENTS + 2;
const RING_TABLE: readonly Float64Array[] = LOWER_RINGS.map((def) => {
  const t = new Float64Array(RING_SLOTS * RING_FIELDS);
  const r0 = def.at(0)[1]!;
  for (let slot = 0; slot < RING_SLOTS; slot++) {
    const a = slot < LOWER_SEGMENTS ? (slot / LOWER_SEGMENTS) * Math.PI * 2 : (slot === LOWER_SEGMENTS ? -ZIP_HALF : ZIP_HALF) / r0;
    const at = def.at(a);
    t[slot * RING_FIELDS] = at[0]!;
    t[slot * RING_FIELDS + 1] = at[1]!;
    t[slot * RING_FIELDS + 2] = at[2]!;
    t[slot * RING_FIELDS + 3] = Math.sin(a);
    t[slot * RING_FIELDS + 4] = Math.cos(a);
  }
  return t;
});
/**
 * How the lower jacket's mesh is laid out, for checks (tools/model): its faces
 * run band by band between the rings, `segments` quads a band; the last two
 * bands are the hem's edge and its turned-under lip, the rest the jacket's body.
 */
export const JACKET_LAYOUT = { segments: LOWER_SEGMENTS, bodyBands: LOWER_RINGS.length - 3, hemLow };
/** Radius (m) of the pants' thighs, for checks (tools/model). */
export const THIGH_RADIUS = 0.112;

/** Thigh radius plus a little room, for keeping the jacket outside the legs. */
const THIGH_ROOM = 0.136;
/** Furthest (m) a raised thigh lifts any point of the jacket. */
const MAX_RIDE_UP = 0.17;
/**
 * How far a thigh must swing up before it lifts the jacket rather than the
 * jacket lying over it: the sine of its angle from hanging straight down,
 * where riding up starts, and over how much more it takes over completely.
 * A riding stance's thighs (~40°) drape; a crouch's or a grab's lift.
 */
const RIDE_UP_FROM = 0.7;
const RIDE_UP_SPAN = 0.22;

/**
 * The jacket from the belly down, rebuilt every pose. A straight jacket on
 * rigid hips would let raised thighs poke straight through it: instead every
 * point inside a thigh is moved out of it (onto the thigh's top side when the
 * thigh is raised), so the jacket bunches up over the legs like real fabric.
 * Drawn from both sides, so looking up under the hem never sees through it.
 */
class JacketLower {
  readonly mesh = new Mesh(new BufferGeometry(), lowerMaterial);
  /**
   * Ring points, zip points and (painted) the split bands' in-between points
   * (FINE_POINTS), in pelvis space, and which point each mesh vertex is.
   */
  private points!: Float32Array;
  private vertexPoint!: Uint16Array;
  private position!: BufferAttribute;
  private readonly ringPoints = LOWER_RINGS.length * LOWER_SEGMENTS;
  /** Where the split bands' points start: after the ring and zip points. */
  private readonly finePoints = this.ringPoints + (ZIP_LAST - ZIP_FIRST + 1) * 2;
  /** A painted jacket: its body bands cut 2 × 2 (WEAR_SPLIT), which changes the mesh's layout. */
  private split = false;

  constructor(jacket: Wear) {
    this.layout(jacket);
  }

  /** Makes the mesh for the jacket: its faces, colors and point table. */
  private layout(w: Wear): void {
    this.split = w.squares !== null;
    const colors: number[] = [];
    const index = this.build(w, colors);
    this.points = new Float32Array((this.finePoints + (this.split ? FINE_POINTS : 0)) * 3);
    this.vertexPoint = new Uint16Array(index);
    this.position = new BufferAttribute(new Float32Array(index.length * 3), 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    // It moves every pose; a fixed sphere around the hips covers it.
    geometry.boundingSphere = new Sphere(new Vector3(0, 0, 0), 0.6);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }

  /**
   * New jacket colors or pattern: rewrites the vertex colors in place (the
   * shape is untouched); to or from a painted jacket the mesh is made again
   * (true: fit it again before it's drawn).
   */
  recolor(jacket: Wear): boolean {
    if ((jacket.squares !== null) !== this.split) {
      this.layout(jacket);
      return true;
    }
    const colors: number[] = [];
    this.build(jacket, colors);
    const attr = this.mesh.geometry.getAttribute('color') as BufferAttribute;
    (attr.array as Float32Array).set(colors);
    attr.needsUpdate = true;
    return false;
  }

  /**
   * The mesh's faces: fills `colors` per vertex and returns which point each
   * vertex is. Plaid colors each face by its column (as the upper jacket's)
   * and by its height at rest, in the upper jacket's rows carried on down;
   * stripes and blocks leave the lower jacket plain.
   */
  private build(w: Wear, colors: number[]): number[] {
    const jacket = w.base;
    const band = shade(jacket, 0.78);
    const under = shade(jacket, 0.6);
    const zip = new Color(FIXED.zip);
    const shell = BODY.spine - TORSO_BOTTOM;
    const body = cloth(w, { grid: { sides: LOWER_SEGMENTS, y0: TORSO_BOTTOM, row: shell / rows(w, shell) } });
    const index: number[] = [];
    const quad = (a: number, b: number, c: number, d: number, color: Color): void => {
      index.push(a, b, c, a, c, d);
      for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
    };
    const point = (ring: number, seg: number): number => ring * LOWER_SEGMENTS + (seg % LOWER_SEGMENTS);
    const last = LOWER_RINGS.length - 1;
    const rest = new Vector3();
    const squares = w.squares;
    for (let ring = 0; ring < last; ring++) {
      for (let seg = 0; seg < LOWER_SEGMENTS; seg++) {
        let color = ring < last - 2 ? jacket : ring === last - 2 ? band : under;
        if (ring < last - 2 && squares) {
          // Painted: the body panel's rows under the chest's (SHELL_FINE), two to a band, each face cut 2 × 2; the band tucked inside takes the first row.
          if (ring === 0) color = squares(BODY_PANEL, SHELL_FINE, TORSO_COLS(seg * WEAR_SPLIT));
          else {
            for (let j = 0; j < WEAR_SPLIT; j++) {
              const fr = (ring - 1) * WEAR_SPLIT + j;
              for (let i = 0; i < WEAR_SPLIT; i++) {
                const fc = seg * WEAR_SPLIT + i;
                quad(this.finePoint(fr, fc), this.finePoint(fr, fc + 1), this.finePoint(fr + 1, fc + 1), this.finePoint(fr + 1, fc), squares(BODY_PANEL, SHELL_FINE + fr, TORSO_COLS(fc)));
              }
            }
            continue;
          }
        } else if (ring < last - 2 && typeof body === 'function') {
          // The middle of the face as the jacket hangs at rest.
          const a = ((seg + 0.5) / LOWER_SEGMENTS) * Math.PI * 2;
          const top = LOWER_RINGS[ring]!.at(a);
          const y0 = top[0]!;
          const r = top[1]!;
          const y1 = LOWER_RINGS[ring + 1]!.at(a)[0]!;
          // Round, not squashed front to back, so the angle finds its column.
          color = body(rest.set(r * Math.sin(a), (y0 + y1) / 2, -r * Math.cos(a)), rest);
        }
        // Wound so the outside faces out (and the turned-under band faces down).
        quad(point(ring, seg), point(ring, seg + 1), point(ring + 1, seg + 1), point(ring + 1, seg), color);
      }
    }
    // Zip: a strip just proud of the front, two points per ring.
    const zipPoint = (ring: number, side: number): number => this.ringPoints + (ring - ZIP_FIRST) * 2 + side;
    for (let ring = ZIP_FIRST; ring < ZIP_LAST; ring++) {
      quad(zipPoint(ring, 0), zipPoint(ring, 1), zipPoint(ring + 1, 1), zipPoint(ring + 1, 0), zip);
    }
    return index;
  }

  /**
   * A point of the split bands' grid (a painted jacket): `fr` rows down from
   * ring 1 (even rows are rings, odd ones halfway to the next), `fc` columns
   * round from the front (even columns are the ring's own points, odd ones
   * halfway to the next). The in-between ones are FINE_POINTS, averaged from
   * the fitted corners each pose (fitFine).
   */
  private finePoint(fr: number, fc: number): number {
    const c = fc % FINE_COLS;
    const half = c >> 1;
    const row = fr >> 1;
    if ((fr & 1) === 0) return (c & 1) === 0 ? (1 + row) * LOWER_SEGMENTS + half : this.finePoints + row * LOWER_SEGMENTS + half;
    const band = this.finePoints + (FINE_RINGS + ((c & 1) === 0 ? 0 : FINE_BANDS) + row) * LOWER_SEGMENTS;
    return band + half;
  }

  /** The split bands' in-between points from the fitted ring points: halfway round each ring, halfway down to the next, and each face's middle. */
  private fitFine(): void {
    const pts = this.points;
    const at = ringIndex;
    for (let k = 0; k < 3; k++) {
      for (let row = 0; row < FINE_RINGS; row++) {
        for (let seg = 0; seg < LOWER_SEGMENTS; seg++) {
          const o = (this.finePoints + row * LOWER_SEGMENTS + seg) * 3 + k;
          pts[o] = ((pts[at(1 + row, seg) + k] ?? 0) + (pts[at(1 + row, seg + 1) + k] ?? 0)) / 2;
        }
      }
      for (let row = 0; row < FINE_BANDS; row++) {
        for (let seg = 0; seg < LOWER_SEGMENTS; seg++) {
          const a = pts[at(1 + row, seg) + k] ?? 0;
          const b = pts[at(1 + row, seg + 1) + k] ?? 0;
          const c = pts[at(2 + row, seg) + k] ?? 0;
          const d = pts[at(2 + row, seg + 1) + k] ?? 0;
          pts[(this.finePoints + (FINE_RINGS + row) * LOWER_SEGMENTS + seg) * 3 + k] = (a + c) / 2;
          pts[(this.finePoints + (FINE_RINGS + FINE_BANDS + row) * LOWER_SEGMENTS + seg) * 3 + k] = (a + b + c + d) / 4;
        }
      }
    }
  }

  /** Rebuilds the lower jacket for a solved pose (all inputs in skier space). */
  fit(pelvisPos: Vector3, pelvisQ: Quaternion, chestQ: Quaternion, hips: Vector3[], knees: Vector3[]): void {
    lowerInv.copy(pelvisQ).invert();
    lowerChest.copy(lowerInv).multiply(chestQ);
    for (let ring = 0; ring < LOWER_RINGS.length; ring++) lowerBend[ring]!.slerpQuaternions(IDENTITY_Q, lowerChest, LOWER_RINGS[ring]!.bend);
    for (let i = 0; i < 2; i++) {
      lowerHips[i]!.copy(hips[i]!).sub(pelvisPos).applyQuaternion(lowerInv);
      lowerKnees[i]!.copy(knees[i]!).sub(pelvisPos).applyQuaternion(lowerInv);
      thighBox(i, lowerHips[i]!, lowerKnees[i]!);
    }
    const pts = this.points;
    for (let ring = 0; ring < LOWER_RINGS.length; ring++) {
      for (let seg = 0; seg < LOWER_SEGMENTS; seg++) {
        this.ringPoint(ring, seg, 1);
        lowerP.toArray(pts, (ring * LOWER_SEGMENTS + seg) * 3);
      }
      if (ring < ZIP_FIRST || ring > ZIP_LAST) continue;
      for (let side = 0; side < 2; side++) {
        this.ringPoint(ring, LOWER_SEGMENTS + side, 1.012);
        lowerP.toArray(pts, (this.ringPoints + (ring - ZIP_FIRST) * 2 + side) * 3);
      }
    }
    if (this.split) this.fitFine();
    const out = this.position.array as Float32Array;
    const map = this.vertexPoint;
    for (let v = 0; v < map.length; v++) {
      const k = (map[v] ?? 0) * 3;
      out[v * 3] = pts[k] ?? 0;
      out[v * 3 + 1] = pts[k + 1] ?? 0;
      out[v * 3 + 2] = pts[k + 2] ?? 0;
    }
    this.position.needsUpdate = true;
  }

  /** One point of a ring (`slot`: a segment's angle, or after them the zip's two sides; RING_TABLE), scaled out by `grow`, into lowerP (pelvis space). */
  private ringPoint(ring: number, slot: number, grow: number): void {
    const def = LOWER_RINGS[ring]!;
    const t = RING_TABLE[ring]!;
    const o = slot * RING_FIELDS;
    const r = t[o + 1]! * grow;
    lowerP.set(r * t[o + 3]!, t[o]!, -r * t[o + 4]! * t[o + 2]!);
    if (def.bend > 0) lowerP.applyQuaternion(lowerBend[ring]!);
    if (!def.push) return;
    // Twice, so a point pushed out of one thigh into the other ends up clear of both.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < 2; i++) if (nearThigh(lowerP, i)) pushOutOfThigh(lowerP, lowerHips[i]!, lowerKnees[i]!);
    }
  }
}

/** Where a ring's point sits in the jacket's points (fitFine; a function, not a closure made per pose). */
function ringIndex(ring: number, seg: number): number {
  return (ring * LOWER_SEGMENTS + (seg % LOWER_SEGMENTS)) * 3;
}

const lowerMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide });
/**
 * A painted jacket's split bands (the six body bands under the one tucked
 * inside, rings 1 to 7): their rings, their bands, the grid's columns round,
 * the in-between points (halfway round each of the rings, halfway down each
 * band, each face's middle) and the body panel's rows above them (the chest's).
 */
const FINE_RINGS = 7;
const FINE_BANDS = 6;
const FINE_COLS = LOWER_SEGMENTS * WEAR_SPLIT;
const FINE_POINTS = (FINE_RINGS + 2 * FINE_BANDS) * LOWER_SEGMENTS;
const SHELL_FINE = 2 * WEAR_SPLIT;
const lowerInv = new Quaternion();
const lowerChest = new Quaternion();
/** Each ring's share of the chest's bend, for the pose being fitted. */
const lowerBend = LOWER_RINGS.map(() => new Quaternion());
const IDENTITY_Q = new Quaternion();
const lowerHips = [new Vector3(), new Vector3()];
const lowerKnees = [new Vector3(), new Vector3()];
const lowerP = new Vector3();
const hemAxis = new Vector3();
const hemNear = new Vector3();
const hemOff = new Vector3();
const hemUp = new Vector3();
const hemRadial = new Vector3();

/**
 * Each thigh's box for the pose being fitted (min x, y, z, then max x, y,
 * z), grown by THIGH_ROOM and a hair more. A point outside it is farther
 * than THIGH_ROOM from the thigh, which pushOutOfThigh would leave alone, so
 * most of the jacket's points skip it (only about 1 in 16 calls moved one).
 */
const thighBoxes = new Float64Array(12);
const THIGH_REACH = THIGH_ROOM + 1e-6;

function thighBox(i: number, hip: Vector3, knee: Vector3): void {
  const b = i * 6;
  thighBoxes[b] = Math.min(hip.x, knee.x) - THIGH_REACH;
  thighBoxes[b + 1] = Math.min(hip.y, knee.y) - THIGH_REACH;
  thighBoxes[b + 2] = Math.min(hip.z, knee.z) - THIGH_REACH;
  thighBoxes[b + 3] = Math.max(hip.x, knee.x) + THIGH_REACH;
  thighBoxes[b + 4] = Math.max(hip.y, knee.y) + THIGH_REACH;
  thighBoxes[b + 5] = Math.max(hip.z, knee.z) + THIGH_REACH;
}

/** Whether `p` is inside thigh `i`'s box (thighBox), so pushOutOfThigh might move it. */
function nearThigh(p: Vector3, i: number): boolean {
  const b = i * 6;
  return (
    p.x >= thighBoxes[b]! &&
    p.y >= thighBoxes[b + 1]! &&
    p.z >= thighBoxes[b + 2]! &&
    p.x <= thighBoxes[b + 3]! &&
    p.y <= thighBoxes[b + 4]! &&
    p.z <= thighBoxes[b + 5]!
  );
}

/**
 * Moves `p` out of the thigh running from `hip` to `knee` (pelvis space).
 * Beside a hanging thigh the jacket is pushed straight out from it. A raised
 * thigh lifts the jacket straight up toward the waist instead, the way a
 * jacket rides up when you pull your knees in, rather than wrapping the leg.
 */
function pushOutOfThigh(p: Vector3, hip: Vector3, knee: Vector3): void {
  hemAxis.subVectors(knee, hip);
  const len2 = hemAxis.lengthSq();
  const t = Math.min(1, Math.max(0, hemOff.subVectors(p, hip).dot(hemAxis) / (len2 || 1)));
  hemNear.copy(hip).addScaledVector(hemAxis, t);
  hemOff.subVectors(p, hemNear);
  const dist = hemOff.length();
  const room = THIGH_ROOM;
  if (dist >= room) return;

  // Straight out from the thigh's axis.
  if (dist > 1e-6) hemRadial.copy(hemOff).multiplyScalar(room / dist - 1);
  else hemRadial.set(room, 0, 0);

  // Straight up until clear of the thigh (as a cylinder): solve
  // |offset + lift * up| = room across the thigh's axis.
  hemAxis.normalize();
  hemUp.set(0, 1, 0).addScaledVector(hemAxis, -hemAxis.y); // up, across the thigh
  const a = hemUp.lengthSq();
  const raised = smooth01((Math.sqrt(a) - RIDE_UP_FROM) / RIDE_UP_SPAN);
  if (raised > 0) {
    hemOff.addScaledVector(hemAxis, -hemOff.dot(hemAxis)); // offset across the thigh
    const b = hemOff.dot(hemUp);
    const c = hemOff.lengthSq() - room * room;
    // Fabric only rides up so far; past that it lies over the leg (below).
    const lift = Math.min(MAX_RIDE_UP, (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a);
    hemRadial.lerp(hemUp.set(0, lift, 0), raised);
  }
  p.add(hemRadial);

  // Where riding up stopped short (or the blend of the two pushes fell
  // inside), drape it over the leg: straight out from the thigh's axis.
  const along = Math.min(Math.sqrt(len2), Math.max(0, hemOff.subVectors(p, hip).dot(hemAxis)));
  hemOff.subVectors(p, hemNear.copy(hip).addScaledVector(hemAxis, along));
  const left = hemOff.length();
  if (left < room && left > 1e-6) p.addScaledVector(hemOff, room / left - 1);
}

// Goggles: a compact frame, tallest in front and tapering toward the
// temples, where it draws in and slips under the helmet's edge (the strap
// comes back out round the back of the helmet). Angles are radians from
// straight ahead.
const GOGGLE_SPAN = 1.62;
const LENS_SPAN = 1.28;
const GOGGLE_DEPTH = 1.12;
const goggleHalf: AngleFn = (a) => 0.034 + 0.011 * Math.max(0, Math.cos((a * Math.PI) / (2 * GOGGLE_SPAN)));
const goggleNose: AngleFn = (a) => 0.016 * Math.max(0, 1 - Math.abs(a) / 0.28) ** 2;
const goggleOuter: AngleFn = (a) => 0.122 - 0.016 * smooth01((Math.abs(a) - 1.1) / 0.5);
/**
 * First person (milestone 18): how far the eyes sit in front of the head's
 * middle, at the goggles' height: just inside the lens. Built from the
 * goggles' own numbers, so every headwear (the pumpkin too) puts the eye in
 * the same place. Looking round turns the eye round the head's middle.
 */
export const EYE_FORWARD = (goggleOuter(0) - 0.002) * GOGGLE_DEPTH;
const HEAD_MIDDLE = new Vector3(0, GOGGLE_Y, 0);
const eyeScale = new Vector3();

// Helmet: a snug, rounded low-profile shell. Across the front its edge
// rests on the goggle frame; past the lens it sweeps down over the ears and
// rises a little toward the back of the head.
const HELMET = { r: 0.13, y: 0.205, squash: 0.95, long: 1.1, back: 0.006 };
const helmetEdge: AngleFn = (a) => {
  const abs = Math.abs(a);
  const front = GOGGLE_Y + goggleHalf(Math.min(abs, LENS_SPAN)) + 0.001;
  const low = 0.135 + 0.02 * smooth01((abs - 2.2) / 0.7);
  return front + (low - front) * smooth01((abs - LENS_SPAN) / 0.45);
};
/** Horizontal radius of the (unstretched) helmet dome at height `y`. */
const helmetRadiusAt = (y: number): number =>
  HELMET.r * Math.sqrt(Math.max(0, 1 - ((y - HELMET.y) / (HELMET.r * HELMET.squash)) ** 2));

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * Head, built up from the base of the neck: gaiter, goggles, then the
 * helmet or a hat (the Santa hat's cone and the beanie's pom are their own
 * swaying mesh). Nothing of the face shows. The jack-o'-lantern replaces
 * the helmet and goggles with a whole pumpkin.
 */
function buildHead(o: Outfit): BufferGeometry {
  const gaiter = new Color(o.gaiter);
  if (o.headwear === 'pumpkin') return merge([...buildGaiter(gaiter), ...buildPumpkin(), buildCarvedFace(true)]);
  const hat = new Color(o.helmet);
  const parts = [
    // Head under everything, in case any gap shows (and through a cap's strap gap).
    paint(new SphereGeometry(0.105, 12, 9).scale(1, 1.08, 1.1).translate(0, 0.2, 0), gaiter),
    ...buildGaiter(gaiter),
    ...buildGoggles(o.goggleFrame, new Color(o.goggleLens)),
  ];
  // The cap, the bucket hat and the Santa hat go over the strap (tucked under, it shows only below their edge).
  switch (o.headwear) {
    case 'fullface':
      parts.push(...buildFullFace(hat), buildStrap(o.goggleStrap, fullFaceRadiusAt(GOGGLE_Y) + 0.001, FULLFACE.strapFrom));
      break;
    case 'beanie':
    case 'holiday':
      parts.push(...buildBeanie(o.headwear === 'holiday' ? HOLIDAY_RED : hat, o.headwear === 'holiday'), buildStrap(o.goggleStrap, BEANIE.r + BEANIE.rib + 0.002));
      break;
    case 'cap':
      parts.push(...buildCap(hat, gaiter), buildStrap(o.goggleStrap, CAP.r - 0.016));
      break;
    case 'bucket':
      parts.push(...buildBucket(hat), buildStrap(o.goggleStrap, BUCKET.r - 0.01));
      break;
    case 'hood':
      parts.push(...buildHelmet(hat, o.goggleStrap, true), ...buildHood(wear(o, 'jacket')));
      break;
    case 'santa':
      parts.push(...buildSantaBase(), buildStrap(o.goggleStrap, SANTA.r - 0.014));
      break;
    default:
      parts.push(...buildHelmet(hat, o.goggleStrap));
  }
  return merge(parts);
}

/** Neck gaiter pulled up over the chin and nose, following the jaw, tucked under the goggles and helmet. */
function buildGaiter(color: Color): BufferGeometry[] {
  const profile = [
    [0.074, -0.02],
    [0.078, 0.02],
    [0.086, 0.06],
    [0.097, 0.1],
    [0.102, 0.135],
    [0.103, 0.165],
    [0.1, 0.19],
    [0.097, 0.205],
  ].map(([r, y]) => new Vector2(r, y));
  const face = (g: BufferGeometry): BufferGeometry => g.scale(1, 1, 1.13).translate(0, 0, -0.006);
  // The hemmed seam round the neck: a little lighter on a dark gaiter, a little darker on a light one.
  const seam = color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.25 ? color.clone().lerp(new Color('#ffffff'), 0.08) : shade(color, 0.82);
  return [
    paint(face(new LatheGeometry(profile, 18)), color),
    paint(face(prism(0.0835, 0.0875, 0.012, 18).translate(0, 0.048, 0)), seam),
    // Nose under the fabric, just below the goggles.
    paint(new IcosahedronGeometry(0.028, 0).scale(0.7, 0.9, 0.85).translate(0, 0.166, -0.118), color),
  ];
}

/** `hooded`: under the hood, which hides the vents and the strap, so they're left out. */
function buildHelmet(helmet: Color, strap: string, hooded = false): BufferGeometry[] {
  const fit = (g: BufferGeometry): BufferGeometry => g.scale(1, 1, HELMET.long).translate(0, 0, HELMET.back);

  // Dome, with every vertex below the edge line lifted onto it.
  const shell = new SphereGeometry(HELMET.r, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.66)
    .scale(1, HELMET.squash, 1)
    .translate(0, HELMET.y, 0);
  const p = shell.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const edge = helmetEdge(Math.atan2(p.getX(i), -p.getZ(i)));
    if (p.getY(i) < edge) p.setY(i, edge);
  }

  const edgeColor = shade(helmet, 0.72);
  const parts = [paint(fit(shell), helmet)];
  // A slim rolled edge all round, a touch proud of the shell.
  const trimR: AngleFn = (a) => helmetRadiusAt(helmetEdge(a)) + 0.003;
  parts.push(
    paint(
      fit(curvedPanel((a) => trimR(a) - 0.01, trimR, (a) => helmetEdge(a) + 0.006, (a) => helmetEdge(a) - 0.003, -Math.PI, Math.PI, 40)),
      edgeColor,
    ),
  );
  if (hooded) return parts;
  // Small vents set into the shell: an arc of five over the forehead and two at the back.
  const vents: [number, number][] = [
    [0, 0.7],
    [-0.38, 0.74],
    [0.38, 0.74],
    [-0.76, 0.84],
    [0.76, 0.84],
    [Math.PI - 0.32, 0.95],
    [Math.PI + 0.32, 0.95],
  ];
  for (const [around, down] of vents) {
    // `down` is the angle from the crown; `around` turns from the front.
    const x = Math.sin(down) * Math.sin(around);
    const y = Math.cos(down) * HELMET.squash;
    const z = -Math.sin(down) * Math.cos(around);
    const normal = new Vector3(x, y, z).normalize();
    const slot = new BoxGeometry(0.011, 0.006, 0.03);
    slot.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), normal));
    const sink = HELMET.r - 0.002;
    slot.translate(x * sink, HELMET.y + y * sink, z * sink);
    parts.push(paint(fit(slot), FIXED.vent));
  }
  parts.push(buildStrap(strap, 0.127));
  return parts;
}

/**
 * Goggle strap round the back of the head at radius `r` (before the head's
 * stretch), from `from` rad either side of straight ahead: where the frame
 * slips under the helmet's or hat's edge.
 */
function buildStrap(strap: string, r: number, from = STRAP_FROM): BufferGeometry {
  const strapY: AngleFn = (a) => GOGGLE_Y + 0.012 * smooth01((Math.abs(wrapAngle(a)) - STRAP_FROM) / 1.2);
  return paint(
    fitHead(curvedPanel(constant(r), constant(r + 0.0065), (a) => strapY(a) + 0.014, (a) => strapY(a) - 0.014, from, Math.PI * 2 - from, 20)),
    strap,
  );
}

/** Angle (from straight ahead) where the strap comes out from under the helmet's edge. */
const STRAP_FROM = 1.56;

/** Stretches a round shape front to back like the head (and the helmet). */
function fitHead(g: BufferGeometry): BufferGeometry {
  return g.scale(1, 1, HELMET.long).translate(0, 0, HELMET.back);
}

/**
 * A dome over the head (radius `r`, `squash` tall, centered at the goggles'
 * height) with every vertex below `edge` lifted onto it, before fitHead.
 */
function hatDome(r: number, squash: number, edge: AngleFn, widthSegments: number, heightSegments: number): BufferGeometry {
  const dome = new SphereGeometry(r, widthSegments, heightSegments, 0, Math.PI * 2, 0, Math.PI * 0.72).scale(1, squash, 1).translate(0, GOGGLE_Y, 0);
  const p = dome.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const e = edge(Math.atan2(p.getX(i), -p.getZ(i)));
    if (p.getY(i) < e) p.setY(i, e);
  }
  return dome;
}

/** Horizontal radius of a hatDome at height `y`. */
function domeRadiusAt(r: number, squash: number, y: number): number {
  return r * Math.sqrt(Math.max(0, 1 - ((y - GOGGLE_Y) / (r * squash)) ** 2));
}

/**
 * Knit beanie: a tall ribbed crown slouching back, a thick folded cuff
 * resting on the goggles, and a pom (buildPom) that sways. `rib` is how far
 * the ribs stand out of the knit, `slouch` how far back the crown sags.
 */
const BEANIE = { r: 0.125, squash: 1.3, cuff: 0.05, rib: 0.006, slouch: 0.05 };
/** The beanie's crown top (before fitHead), where the pom sits. */
const BEANIE_TOP = GOGGLE_Y + BEANIE.r * BEANIE.squash;

/**
 * The holiday beanie (the 2026 holiday gift, core/gifts.ts): the beanie knit
 * in red with a white band of green stitches round the crown, a white cuff
 * ribbed in green, and a white pom.
 */
const HOLIDAY_RED = new Color('#b8282e');
const HOLIDAY_WHITE = new Color('#f3efe6');
const HOLIDAY_GREEN = new Color('#1f6b3c');
const HOLIDAY_BAND: readonly [number, number] = [0.285, 0.32];

function buildBeanie(color: Color, holiday = false): BufferGeometry[] {
  const { r, squash, cuff, rib, slouch } = BEANIE;
  const COLUMNS = 24;
  const ribColor = shade(color, 0.78);
  const column = (c: Vector3, n: number): number => Math.floor(((around(c) + Math.PI) / (Math.PI * 2)) * n);
  const ribs = (n: number): FaceColor =>
    holiday
      ? n === COLUMNS
        ? (c) => (c.y >= HOLIDAY_BAND[0] && c.y < HOLIDAY_BAND[1] ? (column(c, n) % 2 === 0 ? HOLIDAY_GREEN : HOLIDAY_WHITE) : column(c, n) % 2 === 0 ? HOLIDAY_RED : ribColor)
        : (c) => (column(c, n) % 4 === 0 ? HOLIDAY_GREEN : HOLIDAY_WHITE)
      : (c) => (column(c, n) % 2 === 0 ? color : ribColor);
  // The crown's ribs: every other column of the dome stands out (fading
  // toward the top, where they gather), then the top sags back.
  const dome = hatDome(r, squash, helmetEdge, COLUMNS, 12);
  const p = dome.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const out = (i % (COLUMNS + 1)) % 2 === 0 ? rib * (1 - smooth01((y - 0.27) / 0.08)) : 0;
    const flat = Math.hypot(p.getX(i), p.getZ(i));
    if (flat > 1e-6) {
      const k = (flat + out) / flat;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    p.setZ(i, p.getZ(i) + slouch * smooth01((y - 0.25) / (BEANIE_TOP - 0.25)) ** 1.5);
  }
  const crown = paint(fitHead(dome), ribs(COLUMNS));
  return [crown, paint(fitHead(buildCuff(r, squash, helmetEdge, cuff, rib + 0.005, rib, 40)), ribs(40))];
}

/**
 * A folded cuff hugging a hatDome from its `edge` up `height` m, `out` m
 * proud of the dome, with a lip top and bottom. Every other column stands
 * out by `bump` (knit ribs, fluffy fur).
 */
function buildCuff(r: number, squash: number, edge: AngleFn, height: number, out: number, bump: number, segments: number): BufferGeometry {
  const pos: number[] = [];
  const at = (a: number, y: number, o: number): Vector3 => {
    const rr = domeRadiusAt(r, squash, y) + o;
    return new Vector3(rr * Math.sin(a), y, -rr * Math.cos(a));
  };
  const quad = (p: Vector3, q: Vector3, s: Vector3, t: Vector3, facing: Vector3): void => {
    pos.push(...outward(p, q, s, facing), ...outward(p, s, t, facing));
  };
  const facing = new Vector3();
  for (let i = 0; i < segments; i++) {
    const a0 = -Math.PI + (Math.PI * 2 * i) / segments;
    const a1 = -Math.PI + (Math.PI * 2 * (i + 1)) / segments;
    const o0 = out + (i % 2 === 0 ? bump : 0);
    const o1 = out + ((i + 1) % 2 === 0 ? bump : 0);
    const e0 = edge(a0) - 0.003;
    const e1 = edge(a1) - 0.003;
    const b0 = at(a0, e0, o0);
    const b1 = at(a1, e1, o1);
    const t0 = at(a0, e0 + height, o0);
    const t1 = at(a1, e1 + height, o1);
    const bi0 = at(a0, e0, -0.004);
    const bi1 = at(a1, e1, -0.004);
    const ti0 = at(a0, e0 + height, -0.004);
    const ti1 = at(a1, e1 + height, -0.004);
    const mid = (a0 + a1) / 2;
    quad(b0, b1, t1, t0, facing.set(Math.sin(mid), 0, -Math.cos(mid))); // outside
    quad(ti0, t0, t1, ti1, facing.set(0, 1, 0)); // top lip
    quad(bi0, bi1, b1, b0, facing.set(0, -1, 0)); // bottom lip
  }
  const band = new BufferGeometry();
  band.setAttribute('position', new Float32BufferAttribute(pos, 3));
  band.computeVertexNormals();
  return band;
}

/**
 * The beanie's pom on top: a shaggy ball drawn with the cloth material, so
 * it sways a little. A lighter tone on a dark beanie, darker on a light one.
 */
function buildPom(color: Color, pom?: Color): BufferGeometry {
  const light = color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.45;
  const pomColor = pom ?? (light ? color.clone().lerp(new Color('#ece8de'), 0.6) : shade(color, 0.72));
  const top = BEANIE_TOP;
  const ball = new IcosahedronGeometry(0.044, 1);
  // Shaggy: each corner in or out by its position (so corners shared by faces move together).
  const bp = ball.getAttribute('position');
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    const k = 1 + 0.14 * Math.sin(x * 157 + y * 91) * Math.cos(z * 133 - x * 47);
    bp.setXYZ(i, x * k, y * k * 0.9, z * k);
  }
  const g = fitHead(
    merge([
      paint(prism(0.013, 0.01, 0.022, 6).translate(0, top - 0.01, BEANIE.slouch), shade(color, 0.85)),
      paint(ball.translate(0, top + 0.04, BEANIE.slouch + 0.004), pomColor),
    ]),
  );
  // Sway grows from the knot to the top of the pom.
  const pos = g.getAttribute('position');
  const sway = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) sway[i] = 0.06 + 0.08 * Math.min(1, Math.max(0, (pos.getY(i) - top) / 0.08));
  g.setAttribute('sway', new BufferAttribute(sway, 1));
  return g;
}

/**
 * Cap worn backwards: a shallow six-panel crown with a button on top, its
 * flat brim out over the back of the neck, and the strap gap at the front
 * (the balaclava shows through it) just above the goggles.
 */
const CAP = { r: 0.126, squash: 0.86, brim: 0.075, brimSpan: 0.95, back: 0.188 };
const capEdge: AngleFn = (a) => {
  const abs = Math.abs(a);
  const front = GOGGLE_Y + goggleHalf(Math.min(abs, LENS_SPAN)) + 0.001;
  return front + (CAP.back - front) * smooth01((abs - LENS_SPAN) / 0.45);
};

function buildCap(color: Color, gap: Color): BufferGeometry[] {
  const { r, squash } = CAP;
  const seam = shade(color, 0.9);
  const GAP = 0.32;
  const crown = paint(fitHead(hatDome(r, squash, capEdge, 24, 10)), (c) => {
    const a = around(c);
    // The strap gap: an arch over the forehead.
    if (Math.abs(a) < GAP && c.y < capEdge(a) + 0.045 * Math.cos((a / GAP) * (Math.PI / 2))) return gap;
    return Math.floor(((a + Math.PI) / (Math.PI * 2)) * 6) % 2 === 0 ? color : seam;
  });
  const top = GOGGLE_Y + r * squash;
  const button = paint(fitHead(prism(0.014, 0.012, 0.008, 8).translate(0, top - 0.003, 0)), seam);
  // The adjuster strap across the bottom of the gap.
  const strapR = (a: number): number => domeRadiusAt(r, squash, capEdge(a) + 0.006) + 0.001;
  const adjuster = paint(
    fitHead(curvedPanel((a) => strapR(a) - 0.004, strapR, (a) => capEdge(a) + 0.012, (a) => capEdge(a) + 0.002, -GAP, GAP, 6)),
    shade(color, 0.7),
  );
  // The brim: flat, rounded, drooping a little toward its edge.
  const inner = domeRadiusAt(r, squash, CAP.back) - 0.004;
  const brimOut: AngleFn = (a) => inner + CAP.brim * Math.sqrt(Math.max(0, Math.cos(((a - Math.PI) / CAP.brimSpan) * (Math.PI / 2))));
  const brim = curvedPanel(constant(inner), brimOut, constant(CAP.back + 0.004), constant(CAP.back - 0.004), Math.PI - CAP.brimSpan, Math.PI + CAP.brimSpan, 12);
  const p = brim.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.15 * Math.max(0, Math.hypot(p.getX(i), p.getZ(i)) - inner));
  brim.computeVertexNormals();
  return [crown, button, adjuster, paint(fitHead(brim), shade(color, 0.86))];
}

/**
 * Bucket hat: a short round crown sitting just above the goggles in front
 * and lower round the sides and back, and a soft brim sloping down all round.
 */
const BUCKET = { r: 0.129, brim: 0.068, drop: 0.04 };
const bucketEdge: AngleFn = (a) => {
  const abs = Math.abs(a);
  const front = GOGGLE_Y + goggleHalf(Math.min(abs, LENS_SPAN)) + 0.002;
  return front + (0.199 - front) * smooth01((abs - LENS_SPAN) / 0.4);
};

function buildBucket(color: Color): BufferGeometry[] {
  const { r, brim: out, drop } = BUCKET;
  // Lathe profiles (radius, height); a height of EDGE is replaced by the hat's edge at that angle.
  const EDGE = -1;
  const crownProfile = [
    [r, EDGE],
    [r - 0.002, 0.286],
    [r - 0.011, 0.318],
    [0.085, 0.334],
    [0.001, 0.337],
  ].map(([x, y]) => new Vector2(x, y));
  const crown = new LatheGeometry(crownProfile, 20);
  const cp = crown.getAttribute('position');
  for (let i = 0; i < cp.count; i++) {
    if (cp.getY(i) === EDGE) cp.setY(i, bucketEdge(Math.atan2(cp.getX(i), -cp.getZ(i))));
  }
  // The brim's cross-section, counterclockwise (inner bottom, outer bottom, outer top, inner top), heights from the edge.
  const brimProfile = [
    [r - 0.002, -0.002],
    [r + out, -drop - 0.006],
    [r + out, -drop],
    [r - 0.002, 0.006],
    [r - 0.002, -0.002],
  ].map(([x, y]) => new Vector2(x, y));
  const brim = new LatheGeometry(brimProfile, 24);
  const bp = brim.getAttribute('position');
  for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) + bucketEdge(Math.atan2(bp.getX(i), -bp.getZ(i))));
  return [paint(fitHead(crown), color), paint(fitHead(brim), shade(color, 0.88))];
}

/**
 * A shell round the whole head with an opening for the face (the hood, the
 * full-face helmet): rings at `rows` heights (the lowest following `bottom`
 * when given), `radius` out at each angle and height. Each ring runs from
 * one side of the opening round the back to the other, `open(y)` rad either
 * side of straight ahead (0: a closed ring), so the opening's edge is a
 * clean line of corners.
 */
interface FaceShell {
  rows: readonly number[];
  bottom?: AngleFn;
  radius: (a: number, y: number) => number;
  open: (y: number) => number;
}

/** A corner of `s` at angle `a` on ring `j`, `scale` of the way out. */
function shellPoint(s: FaceShell, a: number, j: number, scale: number): Vector3 {
  const y = j === 0 && s.bottom ? s.bottom(a) : s.rows[j]!;
  const r = s.radius(a, y) * scale;
  return new Vector3(r * Math.sin(a), y, -r * Math.cos(a));
}

/** The shell's surface, `scale` of the way out, in `columns` columns; a lining (`inward`) faces in. */
function buildFaceShell(s: FaceShell, columns: number, scale: number, inward: boolean): BufferGeometry {
  const ring = (j: number): Vector3[] => {
    const half = s.open(s.rows[j]!);
    const points: Vector3[] = [];
    for (let i = 0; i <= columns; i++) points.push(shellPoint(s, half + ((Math.PI * 2 - 2 * half) * i) / columns, j, scale));
    return points;
  };
  const pos: number[] = [];
  const out = new Vector3();
  let lower = ring(0);
  for (let j = 1; j < s.rows.length; j++) {
    const upper = ring(j);
    for (let i = 0; i < columns; i++) {
      const a0 = lower[i]!;
      const a1 = lower[i + 1]!;
      const b0 = upper[i]!;
      const b1 = upper[i + 1]!;
      out.copy(a0).add(b1).setY(0).multiplyScalar(inward ? -1 : 1);
      pos.push(...outward(a0, a1, b1, out), ...outward(a0, b1, b0, out));
    }
    lower = upper;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * The rolled edge round the shell's opening on the skier's left (+X; the
 * hood mirrors it with bothSides, so both sides are wound alike), from the
 * outside over to the lining (`lining` of the way out), bulging `bulge(y)`
 * m out in the middle.
 */
function buildFaceRim(s: FaceShell, lining: number, bulge: (y: number) => number): BufferGeometry {
  const pos: number[] = [];
  const out = new Vector3();
  const mid = (o: Vector3, l: Vector3): Vector3 => {
    const m = o.clone().add(l).multiplyScalar(0.5);
    const flat = Math.hypot(m.x, m.z);
    const b = bulge(m.y);
    return m.set(m.x * (1 + b / flat), m.y, m.z * (1 + b / flat));
  };
  for (let j = 1; j < s.rows.length; j++) {
    const h0 = s.open(s.rows[j - 1]!);
    const h1 = s.open(s.rows[j]!);
    if (h0 === 0 && h1 === 0) continue;
    const o0 = shellPoint(s, h0, j - 1, 1);
    const o1 = shellPoint(s, h1, j, 1);
    const l0 = shellPoint(s, h0, j - 1, lining);
    const l1 = shellPoint(s, h1, j, lining);
    const m0 = mid(o0, l0);
    const m1 = mid(o1, l1);
    // Facing into the opening (toward straight ahead) and forward.
    const a = (h0 + h1) * 0.5;
    out.set(-Math.cos(a), 0, -Math.sin(a)).add(fc.set(Math.sin(a), 0, -Math.cos(a)));
    // Copied: outward() reuses fc, so the next row mustn't read it.
    const facing = out.clone();
    pos.push(...outward(o0, o1, m1, facing), ...outward(o0, m1, m0, facing));
    pos.push(...outward(m0, m1, l1, facing), ...outward(m0, l1, l0, facing));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Hood up over the helmet (reworked in milestone 37: it was far too big and
 * stood off the jacket): snug over the crown, about 2 cm clear of the
 * helmet, fuller at the back where a hood hangs, its roomy oval opening
 * framing the goggles and the gaiter down to the chin, tapering at the
 * bottom into the collar. A small peak juts over the brow (the rim's roll
 * grows there), a seam ridge runs over the top from the brow to the back,
 * the hem round the opening is a little lighter, and two drawcords hang at
 * the chin. Lined only where the opening shows the inside, in a lighter
 * shade of the jacket (So Faded: its grey). The shell takes the jacket's
 * pattern: plaid's check, blocks' second color (as the shoulders), and a
 * painted or printed jacket's body squares, its top rows down the hood.
 */
const HOOD_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0.35],
  [0.058, 0.341],
  [0.094, 0.323],
  [0.119, 0.299],
  [0.136, 0.271],
  [0.146, 0.241],
  [0.151, 0.205],
  [0.149, 0.17],
  [0.143, 0.135],
  [0.136, 0.1],
  [0.13, 0.065],
  [0.126, 0.035],
  [0.126, 0.01],
  [0.128, -0.022],
];
/** The hood's radius at height y (from HOOD_PROFILE). */
function hoodRadiusAt(y: number): number {
  for (let i = 1; i < HOOD_PROFILE.length; i++) {
    const [r0, y0] = HOOD_PROFILE[i - 1]!;
    const [r1, y1] = HOOD_PROFILE[i]!;
    if (y <= y0 && y >= y1) return r0 + ((r1 - r0) * (y0 - y)) / (y0 - y1);
  }
  return HOOD_PROFILE[HOOD_PROFILE.length - 1]![0];
}
/**
 * `long` and `back` stretch and move it like the helmet (a little more);
 * `full`: how much roomier the back is; the opening's half-angle at its
 * widest (`wide`), from `chin` up to `brow`; the lining `lining` of the way
 * out, reaching `liningSpan` rad in from the opening's edge in
 * `liningColumns`; the rim's roll (`hem`) and the peak's (`peak`, over the
 * top `peakRise` m of the opening); the seam's half-width and height.
 */
const HOOD = {
  long: 1.1,
  back: 0.014,
  full: 0.08,
  wide: 1.12,
  chin: 0.015,
  brow: 0.3,
  lining: 0.93,
  liningSpan: 0.95,
  liningColumns: 3,
  hem: 0.006,
  peak: 0.016,
  peakRise: 0.07,
  seam: 0.007,
  seamUp: 0.004,
  columns: 16,
};
const HOOD_SHELL: FaceShell = {
  rows: [-0.022, 0.005, 0.03, 0.055, 0.08, 0.105, 0.13, 0.155, 0.18, 0.205, 0.23, 0.255, 0.28, 0.3, 0.318, 0.333, 0.344, 0.35],
  radius: (a, y) => hoodRadiusAt(y) * (1 + HOOD.full * Math.max(0, -Math.cos(a))),
  open: (y) => {
    const t = (2 * y - HOOD.chin - HOOD.brow) / (HOOD.brow - HOOD.chin);
    return Math.abs(t) >= 1 ? 0 : HOOD.wide * (1 - t * t) ** 0.4;
  },
};
const WHITE = new Color('#ffffff');

function buildHood(w: Wear): BufferGeometry[] {
  const fit = (g: BufferGeometry): BufferGeometry => g.scale(1, 1, HOOD.long).translate(0, 0, HOOD.back);
  // A painted jacket's trims follow its hood squares, not the Locker color under them (So Faded keeps its grey lining).
  const main = isCustomPattern(w.pattern) ? hoodMain(w) : w.base;
  const lining = main === w.base ? w.lining : shade(main, 0.7);
  const hem = main.clone().lerp(WHITE, 0.16);
  const cord = (x: number): BufferGeometry[] => [
    paint(fit(new BoxGeometry(0.006, 0.07, 0.006).translate(x, 0.02, -0.122)), FIXED.zip),
    paint(fit(new BoxGeometry(0.013, 0.02, 0.013).translate(x, -0.02, -0.122)), FIXED.zip),
  ];
  return [
    paint(fit(buildFaceShell(HOOD_SHELL, HOOD.columns, 1, false)), hoodCloth(w)),
    paint(fit(bothSides(buildHoodLining(HOOD_SHELL))), lining),
    paint(fit(bothSides(buildFaceRim(HOOD_SHELL, HOOD.lining, hoodRoll))), hem),
    paint(fit(buildHoodSeam(HOOD_SHELL)), shade(main, 0.82)),
    ...cord(-0.058),
    ...cord(0.058),
  ];
}

/** The rim's roll at height y: the hem, growing into the peak over the top of the opening. */
function hoodRoll(y: number): number {
  return HOOD.hem + HOOD.peak * smooth01((y - (HOOD.brow - HOOD.peakRise)) / HOOD.peakRise);
}

/** The hood shell's color per face: from the jacket's pattern (see buildHood). */
function hoodCloth(w: Wear): Color | FaceColor {
  switch (w.pattern) {
    case 'plain':
    case 'stripes':
      return w.base;
    case 'blocks':
      return w.accent;
    case 'plaid':
      return (c) => plaidCell(w, Math.floor((around(c) * 0.14) / PLAID_BAND), Math.floor(c.y / PLAID_ROW));
    default: {
      const square = w.squares;
      if (!square) return w.base;
      const cols = BODY_COLS;
      const top = HOOD_SHELL.rows[HOOD_SHELL.rows.length - 1]!;
      return (c) => {
        // Round from the back through the skier's right (as the body panel), its top rows down the hood.
        const col = Math.min(cols - 1, Math.floor(((around(c) + Math.PI) / TAU) * cols));
        const row = Math.min(HOOD_ROWS - 1, Math.max(0, Math.floor(((top - c.y) / (top - HOOD_SHELL.rows[0]!)) * HOOD_ROWS)));
        return square(BODY_PANEL, row, ((col % cols) + cols) % cols);
      };
    }
  }
}
/** A painted jacket's most common color in the body squares the hood wears (its top HOOD_ROWS rows); the base color unpainted. */
function hoodMain(w: Wear): Color {
  const square = w.squares;
  if (!square) return w.base;
  const counts = new Map<number, { color: Color; n: number }>();
  let best: { color: Color; n: number } | null = null;
  for (let r = 0; r < HOOD_ROWS; r++) {
    for (let c = 0; c < BODY_COLS; c++) {
      const color = square(BODY_PANEL, r, c);
      const key = color.getHex();
      const e = counts.get(key) ?? { color, n: 0 };
      e.n++;
      counts.set(key, e);
      if (!best || e.n > best.n) best = e;
    }
  }
  return best ? best.color : w.base;
}
/** The body panel's columns, and how many of its top rows run down the hood. */
const BODY_COLS = wearPanels('jacket')[BODY_PANEL]!.cols;
const HOOD_ROWS = 8;

/** A geometry built on the skier's left (+X) side, with its mirror on the right. */
function bothSides(left: BufferGeometry): BufferGeometry {
  const right = left.clone().scale(-1, 1, 1);
  flipWinding(right);
  right.computeVertexNormals();
  const g = mergeGeometries([left, right]);
  if (!g) throw new Error('Skier: could not mirror a part');
  left.dispose();
  right.dispose();
  return g;
}

/**
 * The lining on the skier's left (mirrored by bothSides): from the opening's
 * edge `liningSpan` rad round, on every ring the opening shows into
 * (above the brow and below the chin, from straight ahead), facing in.
 */
function buildHoodLining(s: FaceShell): BufferGeometry {
  const n = HOOD.liningColumns;
  const ring = (j: number): Vector3[] => {
    const from = s.open(s.rows[j]!);
    const points: Vector3[] = [];
    for (let i = 0; i <= n; i++) points.push(shellPoint(s, from + (HOOD.liningSpan * i) / n, j, HOOD.lining));
    return points;
  };
  const pos: number[] = [];
  const out = new Vector3();
  let lower = ring(0);
  for (let j = 1; j < s.rows.length; j++) {
    const upper = ring(j);
    for (let i = 0; i < n; i++) {
      const a0 = lower[i]!;
      const a1 = lower[i + 1]!;
      const b0 = upper[i]!;
      const b1 = upper[i + 1]!;
      out.copy(a0).add(b1).setY(0).multiplyScalar(-1);
      pos.push(...outward(a0, a1, b1, out), ...outward(a0, b1, b0, out));
    }
    lower = upper;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * The seam over the top: a low ridge on the middle line from the brow over
 * the crown and down the back, where the hood's two halves are sewn.
 */
function buildHoodSeam(s: FaceShell): BufferGeometry {
  const line: Vector3[] = [];
  const last = s.rows.length - 1;
  // Up the back from the hood's middle height, then over the top and down the front to the brow.
  for (let j = 4; j <= last; j++) line.push(shellPoint(s, Math.PI, j, 1));
  for (let j = last - 1; j >= 0 && s.rows[j]! >= HOOD.brow; j--) line.push(shellPoint(s, 0, j, 1));
  const pos: number[] = [];
  const out = new Vector3();
  const middle = new Vector3(0, GOGGLE_Y, 0);
  const lift = (p: Vector3, k: number): Vector3 => p.clone().add(out.copy(p).sub(middle).normalize().multiplyScalar(k));
  for (let i = 1; i < line.length; i++) {
    const p0 = line[i - 1]!;
    const p1 = line[i]!;
    const r0 = lift(p0, HOOD.seamUp);
    const r1 = lift(p1, HOOD.seamUp);
    for (const x of [-HOOD.seam, HOOD.seam]) {
      const e0 = lift(p0.clone().setX(x), 0.0005);
      const e1 = lift(p1.clone().setX(x), 0.0005);
      out.copy(p0).add(p1).multiplyScalar(0.5).sub(middle);
      out.x += x * 4;
      pos.push(...outward(e0, e1, r1, out), ...outward(e0, r1, r0, out));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Full-face helmet, enduro style, built from parts, all in the helmet
 * color: an oversized shell whose edge sits just over the goggles and drops
 * diagonally down the cheeks to the jaw, with a trim round the port; a dark
 * lining inside; a separate angular chin guard jutting to a point well out
 * in front of the gaiter; and a broad visor flaring from temple to temple,
 * tilted up. The goggle strap goes round the outside from the port's edge.
 */
const FULLFACE_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0.34],
  [0.062, 0.332],
  [0.103, 0.311],
  [0.131, 0.277],
  [0.147, 0.232],
  [0.152, 0.19],
  [0.149, 0.148],
  [0.142, 0.108],
  [0.134, 0.072],
  [0.129, 0.042],
];
/** The shell's radius at height y (from FULLFACE_PROFILE). */
function fullFaceRadiusAt(y: number): number {
  for (let i = 1; i < FULLFACE_PROFILE.length; i++) {
    const [r0, y0] = FULLFACE_PROFILE[i - 1]!;
    const [r1, y1] = FULLFACE_PROFILE[i]!;
    if (y <= y0 && y >= y1) return r0 + ((r1 - r0) * (y0 - y)) / (y0 - y1);
  }
  return FULLFACE_PROFILE[FULLFACE_PROFILE.length - 1]![0];
}
/** `port`: half-angle of the eye port at the top; `brow`: its top edge, just over the goggles. */
const FULLFACE = { port: 0.95, brow: 0.262, jaw: 0.045, lining: 0.93, strapFrom: 1.25 };
/** Height of the shell's edge at angle a: over the goggles in front, then diagonally down the cheek to the jaw. */
const fullFaceEdge: AngleFn = (a) => {
  const abs = Math.abs(a);
  return FULLFACE.brow + (FULLFACE.jaw - FULLFACE.brow) * smooth01((abs - FULLFACE.port) / 0.45) + 0.015 * smooth01((abs - 2.2) / 0.8);
};

function buildFullFace(color: Color): BufferGeometry[] {
  const SEGMENTS = 24;
  const shell = (segments: number): BufferGeometry => {
    // Bottom to top, so the faces look out.
    const g = new LatheGeometry(
      FULLFACE_PROFILE.map(([r, y]) => new Vector2(r, y)).reverse(),
      segments,
    );
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const e = fullFaceEdge(Math.atan2(p.getX(i), -p.getZ(i)));
      if (p.getY(i) < e) p.setY(i, e);
    }
    return g;
  };
  const lining = shell(12).scale(FULLFACE.lining, 1, FULLFACE.lining);
  flipWinding(lining);
  // A rubber trim round the port, from the lining out to just proud of the shell.
  const trimSpan = FULLFACE.port + 0.6;
  const trim = curvedPanel(
    (a) => fullFaceRadiusAt(fullFaceEdge(a)) * FULLFACE.lining,
    (a) => fullFaceRadiusAt(fullFaceEdge(a)) + 0.003,
    (a) => fullFaceEdge(a) + 0.006,
    (a) => fullFaceEdge(a) - 0.002,
    -trimSpan,
    trimSpan,
    18,
  );
  const parts = [paint(fitHead(shell(SEGMENTS)), color), paint(fitHead(lining), FIXED.vent), paint(fitHead(trim), color)];

  // Chin guard: a thick band from cheek to cheek, held off the face and
  // drawn out to a point in front; lower in the middle, rising to meet the cheeks.
  const CHIN = 1.6;
  const chinIn: AngleFn = (a) => 0.124 + 0.02 * Math.cos(a) ** 2;
  const chinOut: AngleFn = (a) => chinIn(a) + 0.02 + 0.035 * Math.max(0, 1 - Math.abs(a) / CHIN) ** 2;
  const chinTop: AngleFn = (a) => 0.13 + 0.06 * smooth01((Math.abs(a) - 0.5) / 1.0);
  const chinBottom: AngleFn = (a) => 0.03 + 0.03 * smooth01((Math.abs(a) - 0.4) / 1.0);
  parts.push(paint(fitHead(curvedPanel(chinIn, chinOut, chinTop, chinBottom, -CHIN, CHIN, 16)), color));

  // Visor: rooted on the shell just over the port, long in the middle and
  // flaring out past the temples, tilted up as it goes out.
  const SPAN = 1.45;
  const rootY = 0.29;
  const visorIn: AngleFn = () => fullFaceRadiusAt(rootY) - 0.005;
  const visorOut: AngleFn = (a) => visorIn(a) + 0.016 + 0.07 * Math.cos((a / SPAN) * (Math.PI / 2)) ** 0.5;
  const visorY: AngleFn = (a) => rootY - 0.04 * (a / SPAN) ** 2;
  // Thicker down the middle, like a ridge.
  const visorHalf: AngleFn = (a) => 0.005 + 0.005 * Math.cos((a / SPAN) * (Math.PI / 2));
  const visor = curvedPanel(visorIn, visorOut, (a) => visorY(a) + visorHalf(a), (a) => visorY(a) - visorHalf(a), -SPAN, SPAN, 16);
  const vp = visor.getAttribute('position');
  for (let i = 0; i < vp.count; i++) {
    const out = Math.hypot(vp.getX(i), vp.getZ(i)) - visorIn(0);
    vp.setY(i, vp.getY(i) + 0.26 * Math.max(0, out));
  }
  visor.computeVertexNormals();
  parts.push(paint(fitHead(visor), color));
  return parts;
}

/** Turns every triangle of a geometry inside out (a lining seen from within). */
function flipWinding(g: BufferGeometry): void {
  const index = g.index;
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, b);
    }
    return;
  }
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i + 1);
    const y = p.getY(i + 1);
    const z = p.getZ(i + 1);
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, x, y, z);
  }
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Goggles under the helmet's front edge: a matte frame with a notch for the
 * nose, and a tinted mirror lens set just proud of it, lighter at the top
 * where it catches the sky.
 */
function buildGoggles(frame: string, lens: Color): BufferGeometry[] {
  const lensTop = lens.clone().lerp(new Color(FIXED.lensSky), 0.12);
  const lensBottom = shade(lens, 0.92);
  const half = goggleHalf;
  const nose = goggleNose;
  const onFace = (g: BufferGeometry): BufferGeometry => g.scale(1, 1, GOGGLE_DEPTH).translate(0, GOGGLE_Y, 0);
  const lensIn: AngleFn = (a) => goggleOuter(a) - 0.002;
  const lensOut: AngleFn = (a) => goggleOuter(a) + 0.003;
  return [
    paint(
      onFace(curvedPanel((a) => goggleOuter(a) - 0.012, goggleOuter, half, (a) => -half(a) + nose(a), -GOGGLE_SPAN, GOGGLE_SPAN, 26)),
      frame,
    ),
    paint(onFace(curvedPanel(lensIn, lensOut, (a) => half(a) - 0.006, constant(-0.002), -LENS_SPAN, LENS_SPAN, 22)), lensTop),
    paint(
      onFace(curvedPanel(lensIn, lensOut, constant(-0.002), (a) => -half(a) + nose(a) + 0.006, -LENS_SPAN, LENS_SPAN, 22)),
      lensBottom,
    ),
  ];
}

/**
 * Santa hat in place of the helmet: a red dome pulled down to the goggles,
 * a fluffy white fur cuff round its edge (buildSantaBase, part of the
 * head), then a red cone from the dome's top that flops back and to one
 * side with a pom-pom at its tip (buildSantaHat). The cone is drawn with
 * the cloth material: its `sway` weight is 0 at its base and grows toward
 * the tip, so the tip and pom-pom sway like the banners. The dome is cut
 * flat at `base`, inside the cone's first ring.
 */
const SANTA = { r: 0.128, squash: 1, fur: 0.046, base: 0.255, furOut: 0.016 };
/** The Santa hat's edge: the helmet's across the goggles, then level round the back (a fur brim sits level). */
const santaEdge: AngleFn = (a) => Math.max(helmetEdge(a), 0.172);

function buildSantaBase(): BufferGeometry[] {
  const { r, squash, fur, base } = SANTA;
  const dome = hatDome(r, squash, santaEdge, 20, 10);
  const p = dome.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, Math.min(p.getY(i), base + 0.007));
  const furColor = new Color(FIXED.hatFur);
  const furShade = shade(furColor, 0.9);
  const tufts: FaceColor = (c) => (Math.floor(((around(c) + Math.PI) / (Math.PI * 2)) * 32) % 2 === 0 ? furColor : furShade);
  return [paint(fitHead(dome), FIXED.hatRed), paint(fitHead(buildCuff(r, squash, santaEdge, fur, SANTA.furOut - 0.004, 0.004, 32)), tufts)];
}

function buildSantaHat(): BufferGeometry {
  // Cone: rings along a path from the dome's top to the tip.
  const RINGS = 7;
  const SIDES = 12;
  const path = (t: number, out: Vector3): Vector3 => out.set(0.035 * t * t, SANTA.base + 0.15 * t - 0.035 * t * t * t, 0.006 + 0.012 * t + 0.1 * t * t);
  // Wide enough at its base to cover the dome's flat top, staying full a while before it narrows.
  const base = domeRadiusAt(SANTA.r, SANTA.squash, SANTA.base) + 0.002;
  const radius = (t: number): number => base * (1 - t ** 1.4) + 0.008 * t;
  const rings: Vector3[][] = [];
  const c = new Vector3();
  const ahead = new Vector3();
  const tangent = new Vector3();
  const across = new Vector3();
  const fore = new Vector3();
  for (let k = 0; k <= RINGS; k++) {
    const t = k / RINGS;
    tangent.subVectors(path(Math.min(1, t + 0.01), ahead), path(Math.max(0, t - 0.01), fore)).normalize();
    path(t, c);
    across.set(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize();
    fore.crossVectors(across, tangent).normalize(); // -Z-ish: the hat's front
    const r = radius(t);
    const ring: Vector3[] = [];
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      ring.push(c.clone().addScaledVector(across, r * Math.sin(a)).addScaledVector(fore, r * Math.cos(a)));
    }
    rings.push(ring);
  }
  const tip = new Vector3();
  const cone: number[] = [];
  for (let k = 0; k < RINGS; k++) {
    for (let j = 0; j < SIDES; j++) {
      const a0 = rings[k]![j]!;
      const a1 = rings[k]![(j + 1) % SIDES]!;
      const b0 = rings[k + 1]![j]!;
      const b1 = rings[k + 1]![(j + 1) % SIDES]!;
      cone.push(...outward(a0, a1, b1, c.copy(a0).sub(path(k / RINGS, tip))), ...outward(a0, b1, b0, c.copy(a0).sub(path(k / RINGS, tip))));
    }
  }
  const coneGeometry = new BufferGeometry();
  coneGeometry.setAttribute('position', new Float32BufferAttribute(cone, 3));
  coneGeometry.computeVertexNormals();
  path(1, tip);
  const pom = new IcosahedronGeometry(0.03, 1).translate(tip.x, tip.y, tip.z);

  const g = fitHead(merge([paint(coneGeometry, FIXED.hatRed), paint(pom, FIXED.hatFur)]));
  // Sway grows with height above the dome; the pom-pom moves as one with the tip.
  const pos = g.getAttribute('position');
  const sway = new Float32Array(pos.count);
  const from = SANTA.base + 0.02;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - from) / (tip.y - from)));
    sway[i] = 0.24 * t * t;
  }
  g.setAttribute('sway', new BufferAttribute(sway, 1));
  return g;
}

/** Triangle a, b, c as a flat list, wound so its face points along `out`. */
function outward(a: Vector3, b: Vector3, c: Vector3, out: Vector3): number[] {
  fa.subVectors(b, a);
  fb.subVectors(c, a);
  const flip = fc.crossVectors(fa, fb).dot(out) < 0;
  return flip ? [a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z] : [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z];
}

// Jack-o'-lantern: a whole ribbed pumpkin for a head, well bigger than the
// helmet and sitting low, so it swallows the head and most of the neck
// (its bottom meets the collar), with a stem in the top's dimple.
const PUMPKIN = { r: 0.185, h: 0.16, y: 0.165, ribs: 8, ribDepth: 0.05 };
/** The carved face was drawn for a 0.152 m pumpkin; its heights scale with it (angles don't need to). */
const FACE_SCALE = PUMPKIN.r / 0.152;
/** Rib bulge at angle a from straight ahead: a rib's middle faces forward. */
const pumpkinRib = (a: number): number => 1 - PUMPKIN.ribDepth * (0.5 - 0.5 * Math.cos(PUMPKIN.ribs * a));
/** Distance from the pumpkin's axis to its skin at angle a and height y (from the pumpkin's middle). */
const pumpkinSkin = (a: number, y: number): number => PUMPKIN.r * pumpkinRib(a) * Math.sqrt(Math.max(0, 1 - (y / PUMPKIN.h) ** 2));

function buildPumpkin(): BufferGeometry[] {
  const profile: Vector2[] = [new Vector2(0.001, -PUMPKIN.h * 0.97)];
  for (let i = 1; i < 8; i++) {
    const phi = -Math.PI / 2 + (i / 8) * Math.PI;
    profile.push(new Vector2(PUMPKIN.r * Math.cos(phi), PUMPKIN.h * Math.sin(phi)));
  }
  profile.push(new Vector2(0.03, PUMPKIN.h * 0.9), new Vector2(0.001, PUMPKIN.h * 0.82));
  const shell = new LatheGeometry(profile, PUMPKIN.ribs * 3);
  const p = shell.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = pumpkinRib(Math.atan2(p.getX(i), -p.getZ(i)));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) + PUMPKIN.y, p.getZ(i) * k);
  }
  const skin = new Color(FIXED.pumpkin);
  const groove = new Color(FIXED.pumpkinGroove);
  const mix = new Color();
  const top = PUMPKIN.y + PUMPKIN.h * 0.82;
  return [
    paint(shell, (c) => mix.copy(skin).lerp(groove, 0.5 - 0.5 * Math.cos(PUMPKIN.ribs * Math.atan2(c.x, -c.z)))),
    paint(prism(0.023, 0.014, 0.075, 6).rotateZ(0.25).rotateX(0.15).translate(0, top - 0.012, 0), FIXED.stem),
  ];
}

/**
 * The carved face: triangle eyes and nose and a toothy grin, laid on the
 * pumpkin's skin. `rim` gives the pale cut flesh round each hole (part of
 * the head); otherwise the holes themselves, a touch further out, drawn
 * unlit so they can glow at night without a light (see setGlow).
 */
function buildCarvedFace(rim: boolean): BufferGeometry {
  const k = FACE_SCALE;
  const grow = rim ? 0.007 * k : 0;
  const lift = rim ? 0.0015 : 0.003;
  const tri = (ac: number, yc: number, w: number, h: number): BufferGeometry =>
    carvedPanel(
      (a) => yc - h / 2 + (h + grow) * Math.max(0, 1 - Math.abs(a - ac) / (w + grow)) + grow * 0.4,
      () => yc - h / 2 - grow,
      ac - w - grow,
      ac + w + grow,
      6,
      lift,
    );
  const MOUTH = 0.56;
  const mid = (a: number): number => (-0.054 + 0.026 * (a / MOUTH) ** 2) * k;
  const half = (a: number): number => (0.023 * Math.sqrt(Math.max(0, 1 - (a / (MOUTH + grow)) ** 2)) + 0.002) * k;
  const notch = (a: number, at: number, w: number): number => (Math.abs(a - at) < w ? 0.017 * k : 0);
  const mouth = carvedPanel(
    (a) => mid(a) + half(a) + grow - (rim ? 0 : notch(a, -0.22, 0.055) + notch(a, 0.22, 0.055)),
    (a) => mid(a) - half(a) - grow + (rim ? 0 : notch(a, 0, 0.06)),
    -MOUTH - grow,
    MOUTH + grow,
    28,
    lift,
  );
  const parts = [tri(-0.3, 0.037 * k, 0.14, 0.058 * k), tri(0.3, 0.037 * k, 0.14, 0.058 * k), tri(0, -0.008 * k, 0.065, 0.032 * k), mouth];
  return rim ? merge(parts.map((g) => paint(g, FIXED.pumpkinFlesh))) : merge(parts.map((g) => paint(g, FIXED.carvedDark)));
}

/** A patch of the pumpkin's skin between bottom(a) and top(a) (heights from its middle), raised by `lift`. */
function carvedPanel(top: AngleFn, bottom: AngleFn, a0: number, a1: number, segments: number, lift: number): BufferGeometry {
  const ROWS = 3;
  const at = (a: number, v: number): Vector3 => {
    const y = bottom(a) + (top(a) - bottom(a)) * v;
    const r = pumpkinSkin(a, y) + lift;
    return new Vector3(r * Math.sin(a), PUMPKIN.y + y, -r * Math.cos(a));
  };
  const pos: number[] = [];
  const out = new Vector3();
  for (let i = 0; i < segments; i++) {
    const a = a0 + ((a1 - a0) * i) / segments;
    const b = a0 + ((a1 - a0) * (i + 1)) / segments;
    for (let j = 0; j < ROWS; j++) {
      const p00 = at(a, j / ROWS);
      const p10 = at(b, j / ROWS);
      const p01 = at(a, (j + 1) / ROWS);
      const p11 = at(b, (j + 1) / ROWS);
      out.set(Math.sin((a + b) / 2), 0, -Math.cos((a + b) / 2));
      pos.push(...outward(p00, p10, p11, out), ...outward(p00, p11, p01, out));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Roomy sleeve, shoulder to elbow (`side` -1 left, 1 right). The left one
 * has a zipped pocket on the outside of the arm. The segment's front (-Z)
 * faces the elbow, out and back; the outside of the arm is between that and
 * -X (out and forward).
 */
function buildUpperArm(w: Wear, side: number): BufferGeometry {
  // The pocket takes the sleeve's color, or the jacket's pocket trim (milestone 37).
  const jacket = w.pattern === 'blocks' ? w.accent : w.base;
  const length = BODY.upperArm;
  // Stripes: two bands round the sleeve (whole rows); blocks: the whole upper sleeve.
  const armRows = w.pattern === 'stripes' ? ARM_ROWS : rows(w, length);
  const sides = sidesFor(w, 9);
  const grid = { sides, y0: 0, row: length / armRows };
  // Painted: the sleeve panel's top rows, from the shoulder; the elbow takes the last.
  const squares: Squares = { panel: side < 0 ? SLEEVE_LEFT : SLEEVE_RIGHT, grid: fineGrid(grid), rows: armRows * F, row: (r) => r, col: UPPER_ARM_COLS[side < 0 ? 0 : 1] };
  const sleeve = cloth(w, {
    stripe: (c) => ARM_STRIPES.includes(Math.floor((c.y / length) * ARM_ROWS)),
    block: () => true,
    grid,
    squares,
  });
  const parts = [
    paint(garmentPrism(w, 0.082, 0.076, length, sides, armRows), sleeve),
    paint(new IcosahedronGeometry(0.077, 1).translate(0, length, 0), w.pattern === 'blocks' ? w.accent : cloth(w, { radius: 0.077, squares: { ...squares, row: () => armRows * F - 1 } })),
  ];
  if (side < 0) {
    const face = 2.13; // turns +X to point at the outside of the arm
    const pocket = (g: BufferGeometry, out: number, y: number): BufferGeometry =>
      g.rotateY(face).translate(Math.cos(face) * out, y, -Math.sin(face) * out);
    parts.push(
      paint(pocket(new BoxGeometry(0.02, 0.08, 0.07), 0.074, 0.11), w.trims[POCKETS] ?? shade(jacket, 0.88)),
      paint(pocket(new BoxGeometry(0.022, 0.006, 0.06), 0.076, 0.075), FIXED.zip),
    );
  }
  return merge(parts);
}

/** The upper sleeve's rows for stripes, and which rows are stripes (from the shoulder). */
const ARM_ROWS = 5;
const ARM_STRIPES = [1, 3];

/** Sleeve flaring toward the wrist (plaid or painted, else plain), then a glove with a thumb. `side` (-1 left, 1 right) picks a painted jacket's sleeve; 0 for a pair that share a geometry. */
function buildForearm(w: Wear, mitten: Color, side: number): BufferGeometry {
  const f = BODY.forearm;
  const jacket = w.base;
  const n = rows(w, f);
  const grid = { sides: sidesFor(w, 9), y0: 0, row: f / n };
  // Painted: the sleeve panel's rows under the upper arm's (UPPER_ARM_ROWS of them), from the elbow.
  const squares: Squares = { panel: side < 0 ? SLEEVE_LEFT : SLEEVE_RIGHT, grid: fineGrid(grid), rows: n * F, row: (r) => rows(w, BODY.upperArm) * F + r, col: FOREARM_COLS[side < 0 ? 0 : 1] };
  return merge([
    paint(garmentPrism(w, 0.076, 0.084, f, grid.sides, n), cloth(w, { grid, squares })),
    // The cuff: the jacket's cuff trim when it has one (milestone 37).
    paint(prism(0.087, 0.087, 0.025, 9).translate(0, f - 0.03, 0), w.trims[CUFFS] ?? shade(jacket, 0.78)),
    paint(prism(0.058, 0.056, 0.05, 10).translate(0, f - 0.01, 0), shade(mitten, 0.74)),
    // A big mitt with a clear thumb, and a darker band over the knuckles.
    paint(new CapsuleGeometry(0.045, 0.055, 3, 10).scale(1.05, 1, 0.84).translate(0, f + BODY.hand, 0), mitten),
    paint(prism(0.049, 0.049, 0.018, 10).scale(1.05, 1, 0.86).translate(0, f + BODY.hand + 0.006, 0), shade(mitten, 0.8)),
    paint(new CapsuleGeometry(0.019, 0.035, 2, 6).rotateX(-0.55).translate(0, f + BODY.hand - 0.012, 0.04), mitten),
  ]);
}

/**
 * Baggy thigh and a knee, with a cargo pocket on the outside of the leg
 * (`side` -1 left, 1 right). In the segment's frame +X is the skier's left,
 * so the outside is -side.
 */
function buildThigh(w: Wear, side: number): BufferGeometry {
  const t = BODY.thigh;
  const r = PANTS.thigh;
  const out = -side * (r - 0.006);
  const pants = w.base;
  const turn = w.pattern === 'stripes' ? SIDE_FACE : 0;
  // Stripes run down the outside of the leg (past the pocket); blocks color the knee down.
  const legRows = rows(w, t);
  const grid = { sides: 12, y0: 0, row: t / legRows };
  // Painted: the leg panel's top rows, from the hip; the knee takes the last.
  const squares: Squares = { panel: side < 0 ? LEG_LEFT : LEG_RIGHT, grid: fineGrid(grid), rows: legRows * F, row: (r) => r, col: LEG_COLS };
  const leg = cloth(w, { stripe: (c) => onSide(c, -side), grid, squares });
  // A painted pair's pockets may take their own color.
  const pocket = w.pattern === 'stripes' ? w.accent : (w.trims[POCKETS] ?? pants);
  return merge([
    paint(garmentPrism(w, r, r + 0.002, t, 12, legRows, turn), leg),
    paint(new IcosahedronGeometry(PANTS.knee, 1).translate(0, t, 0), w.pattern === 'blocks' ? w.accent : cloth(w, { radius: PANTS.knee, squares: { ...squares, row: () => legRows * F - 1 } })),
    // The pocket and its flap above it (toward the hip), on the stripe when there is one.
    paint(new BoxGeometry(0.03, 0.13, 0.1).translate(out, t * 0.55, 0.004), shade(pocket, 0.93)),
    paint(new BoxGeometry(0.036, 0.032, 0.108).translate(out * 1.02, t * 0.55 - 0.072, 0.004), shade(pocket, 0.82)),
  ]);
}

/**
 * Wide pant leg from the knee, flaring to a hem that falls past the ankle
 * over the boot, with a loose fold bunched above it. The boot's upper cuff
 * lives inside it (it follows the shin, so it never pokes through the
 * pants); only its bottom edge shows under the hem. `side` (-1 left, 1
 * right) puts a stripe down the outside; 0 for a pair that share a geometry.
 */
function buildShin(w: Wear, boot: Color, side: number): BufferGeometry {
  const s = BODY.shin;
  const hem = PANTS.hem;
  const pants = w.pattern === 'blocks' ? w.accent : w.base;
  const turn = w.pattern === 'stripes' ? SIDE_FACE : 0;
  const shinRows = rows(w, s + 0.04);
  const grid = { sides: 12, y0: 0, row: (s + 0.04) / shinRows };
  // Painted: the leg panel's rows under the thigh's, from the knee.
  const squares: Squares = { panel: side < 0 ? LEG_LEFT : LEG_RIGHT, grid: fineGrid(grid), rows: shinRows * F, row: (r) => rows(w, BODY.thigh) * F + r, col: LEG_COLS };
  const leg = w.pattern === 'blocks' ? pants : cloth(w, { stripe: (c) => side !== 0 && onSide(c, -side), grid, squares });
  const stripe = w.pattern === 'stripes' && side !== 0;
  // The folds at the hem: a painted pair's cuffs may take their own color.
  const cuff = w.trims[CUFFS] ?? pants;
  const fold = (g: BufferGeometry, k: number): BufferGeometry =>
    paint(g, stripe ? (c) => shade(onSide(c, -side) ? w.accent : pants, k) : shade(cuff, k));
  return merge([
    paint(garmentPrism(w, PANTS.knee - 0.002, hem, s + 0.04, 12, shinRows, turn), leg),
    fold(prism(hem + 0.004, hem + 0.004, 0.035, 12, 1, turn).translate(0, s - 0.1, 0), 0.92),
    fold(prism(hem + 0.003, hem + 0.004, 0.024, 12, 1, turn).translate(0, s + 0.02, 0), 0.8),
    paint(prism(0.078, 0.078, 0.2, 12).translate(0, s - 0.15, 0), boot),
  ]);
}

/** Baggy park pants: thigh and knee radius, and the flared hem's. */
const PANTS = { thigh: THIGH_RADIUS, knee: 0.116, hem: 0.132 };

/**
 * Boot (shell, sole), ski binding and `ski` (from buildSki), in the foot
 * frame (origin at the ankle, the toe toward -z, the ski's top about 0.138 m
 * under it). Milestone 41 rebuilt the binding from parts after Case called
 * the old three boxes bad: a toe piece (base, sloped housing, a jaw over the
 * sole's toe, side wings and a silver release screw), the plate under the
 * boot, and a heel piece (track, a tower with a jaw over the heel, a silver
 * step-in lever and the brake's arms and pads). `bindings` colors the
 * housings, jaws, wings and plate ('' keeps the stock dark ones); the base,
 * track and brake stay dark and the screw and lever silver.
 */
function buildFoot(boot: Color, ski: BufferGeometry, bindings: string): BufferGeometry {
  const color = bindings || FIXED.binding;
  const dark = FIXED.bootSole;
  // Under the boot the base pieces sink 2–4 mm into the ski (its top sits at -0.136 to -0.140 by type), never level with it.
  const base = -0.142;
  const parts: BufferGeometry[] = [
    paint(bootShell(), boot),
    paint(new BoxGeometry(0.118, 0.022, 0.33).translate(0, -0.104, -0.015), FIXED.bootSole),
    // The plate under the boot, its top just under the sole's.
    paint(new BoxGeometry(0.058, 0.0255, 0.3).translate(0, base + 0.01275, -0.02), color),
    // Toe piece: base, the housing sloping down to the front, the jaw over the sole's toe and a wing each side of it.
    paint(new BoxGeometry(0.066, 0.014, 0.14).translate(0, base + 0.007, -0.24), dark),
    paint(wedge(0.062, 0.044, 0.1, 0.022, 0.05).translate(0, base + 0.014, -0.245), color),
    paint(wedge(0.074, 0.066, 0.03, 0.018, 0.022).translate(0, -0.1, -0.19), color),
    paint(new BoxGeometry(0.01, 0.026, 0.045).translate(-0.065, -0.104, -0.18), color),
    paint(new BoxGeometry(0.01, 0.026, 0.045).translate(0.065, -0.104, -0.18), color),
    paint(new CylinderGeometry(0.008, 0.008, 0.006, 6).rotateX(Math.PI / 2).translate(0, -0.113, -0.297), FIXED.buckle),
    // Heel piece: the track, the tower (tallest at the boot), its jaw over the heel, the step-in lever rising behind.
    paint(new BoxGeometry(0.066, 0.014, 0.18).translate(0, base + 0.007, 0.22), dark),
    paint(wedge(0.066, 0.05, 0.11, 0.062, 0.048).translate(0, base + 0.014, 0.225), color),
    paint(wedge(0.07, 0.064, 0.036, 0.016, 0.016).translate(0, -0.092, 0.164), color),
    paint(new BoxGeometry(0.04, 0.008, 0.07).rotateX(-0.5).translate(0, -0.078, 0.3), FIXED.buckle),
    ski,
  ];
  // The brake: an arm folded along each side of the track and a pad at its end.
  for (const s of [-1, 1]) {
    parts.push(paint(new BoxGeometry(0.007, 0.008, 0.13).translate(s * 0.0365, base + 0.008, 0.235), dark));
    parts.push(paint(new BoxGeometry(0.012, 0.018, 0.03).translate(s * 0.04, base + 0.009, 0.3), dark));
  }
  // A cambered ski's arch (milestone 42) is a morph target on the ski alone: merged, every other part's vertices stay put.
  const arch = ski.morphAttributes.position?.[0];
  if (!arch) return merge(parts);
  ski.morphAttributes = {};
  ski.morphTargetsRelative = false;
  let from = 0;
  for (const part of parts) {
    if (part === ski) break;
    from += part.getAttribute('position').count;
  }
  const foot = merge(parts);
  const lift = new Float32Array(foot.getAttribute('position').count * 3);
  lift.set(arch.array as Float32Array, from * 3);
  foot.morphAttributes.position = [new BufferAttribute(lift, 3)];
  foot.morphTargetsRelative = true;
  return foot;
}

/**
 * A snowboard boot in its binding (milestone 22), in the foot frame (origin
 * at the ankle, the board's top 0.146 m under it): a softer, roomier boot
 * than the ski's, in a binding rebuilt from parts in milestone 41: a dark
 * floor, sidewalls, a heelcup round the heel's corners, a highback in two
 * tiers curving round the back of the boot, an ankle strap over the instep
 * (its sides running back to the sidewalls) and a toe strap capping the toe, with silver ratchets on the outside. `bindings`
 * colors all but the floor and the ratchets ('' keeps the stock dark ones).
 * Straps and walls follow bootShell's corners (it's a box, square in
 * section), held 2 mm or more off it.
 */
function buildBoardFoot(side: number, boot: Color, bindings: string): BufferGeometry {
  const drop = 0.015;
  const color = bindings || FIXED.boardBinding;
  const floor = -0.147;
  // The straps a shade darker than the walls, so the front doesn't read as one block of color.
  const strapColor = shade(new Color(color), 0.78);
  const parts: BufferGeometry[] = [
    paint(bootShell().scale(1.06, 1.05, 1.04).translate(0, -drop, 0), boot),
    paint(new BoxGeometry(0.125, 0.024, 0.33).translate(0, -0.104 - drop, -0.015), FIXED.bootSole),
    paint(new BoxGeometry(0.13, 0.0155, 0.32).translate(0, floor + 0.00775, -0.01), FIXED.boardBinding),
  ];
  for (const s of [-1, 1]) parts.push(paint(wedge(0.007, 0.007, 0.27, 0.018, 0.034).translate(s * 0.068, floor, -0.005), color));
  // The heelcup and the highback's lower tier: one wall round the heel's corners (seen from above).
  const heel = roundedBack(0.068, 0.155, 0.02, 0.06);
  parts.push(...wall(heel, floor, 0.07, 0.007).map((g) => paint(g, color)));
  // The highback: wide round the heel, narrower above, its sides kept behind the pants' flared hem (0.132 m round the shin).
  const back: BufferGeometry[] = [
    ...wall(roundedBack(0.072, 0.158, 0.034, 0.13), -0.08, 0.1, 0.008),
    ...wall(roundedBack(0.056, 0.158, 0.034, 0.14), 0.018, 0.09, 0.008),
  ];
  // Leaning a little forward from its foot, toward the calf.
  for (const g of back) parts.push(paint(g.translate(0, 0.08, -0.158).rotateX(-0.08).translate(0, -0.08, 0.158), color));
  // The ankle strap over the instep, just under the pants' hem, and its sides running back and down to the sidewalls.
  const instep: [number, number][] = [
    [-0.07, -0.03],
    [-0.066, -0.011],
    [0.066, -0.011],
    [0.07, -0.03],
  ];
  parts.push(...strap(instep, 0.012, 0.045).map((g) => paint(g.translate(0, 0, -0.045), strapColor)));
  for (const s of [-1, 1]) parts.push(paint(rod(new Vector3(s * 0.076, -0.028, -0.045), new Vector3(s * 0.072, -0.122, 0.06), 0.006, 0.026), strapColor));
  // The toe strap over the toe, square-ish like the boot's toe.
  const toe: [number, number][] = [
    [-0.068, -0.13],
    [-0.068, -0.03],
    [-0.058, -0.012],
    [0.058, -0.012],
    [0.068, -0.03],
    [0.068, -0.13],
  ];
  parts.push(...strap(toe, 0.01, 0.05).map((g) => paint(g.translate(0, 0, -0.105), strapColor)));
  // Ratchets on the outside of each strap.
  parts.push(paint(new BoxGeometry(0.012, 0.024, 0.032).translate(side * 0.082, -0.04, -0.045), FIXED.ratchet));
  parts.push(paint(new BoxGeometry(0.012, 0.024, 0.036).translate(side * 0.079, -0.06, -0.105), FIXED.ratchet));
  return merge(parts);
}

/** A box whose bottom sits at y 0, `w` wide; its top narrows to `topW` and slopes from `yFront` (at -z) to `yBack` (at +z), `len` long, centred on x and z. */
function wedge(w: number, topW: number, len: number, yFront: number, yBack: number): BufferGeometry {
  const g = new BoxGeometry(1, 1, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    const z = p.getZ(i);
    p.setXYZ(i, p.getX(i) * (top ? topW : w), top ? (z < 0 ? yFront : yBack) : 0, z * len);
  }
  return g;
}

/** A path round the back of the heel, seen from above: up the -x side from z `z0`, round a corner of radius `r` to the back at z `zBack`, and down the +x side, `halfW` out. */
function roundedBack(halfW: number, zBack: number, r: number, z0: number): [number, number][] {
  const out: [number, number][] = [[-halfW, z0]];
  const corner = (cx: number, from: number): void => {
    for (let k = 0; k <= 3; k++) {
      const a = from + (Math.PI / 2) * (k / 3);
      out.push([cx + r * Math.sin(a), zBack - r + r * Math.cos(a)]);
    }
  };
  corner(-halfW + r, -Math.PI / 2);
  corner(halfW - r, 0);
  out.push([halfW, z0]);
  return out;
}

/** An upright wall along a path seen from above (x, z), `h` tall from `y0`, `t` thick, built outward of the path (to the left of its direction): one box a stretch, overlapping at the bends. */
function wall(path: readonly [number, number][], y0: number, h: number, t: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i]!;
    const [bx, bz] = path[i + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const nx = -dz / len;
    const nz = dx / len;
    out.push(new BoxGeometry(len + t, h, t).rotateY(Math.atan2(-dz, dx)).translate((ax + bx) / 2 + (nx * t) / 2, y0 + h / 2, (az + bz) / 2 + (nz * t) / 2));
  }
  return out;
}

/** A strap across the foot along a path in its cross-section (x, y), `t` thick and `depth` long in z, built outward (up and out) of the path. */
function strap(path: readonly [number, number][], t: number, depth: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i]!;
    const [bx, by] = path[i + 1]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    out.push(new BoxGeometry(len + t, t, depth).rotateZ(Math.atan2(dy, dx)).translate((ax + bx) / 2 + (nx * t) / 2, (ay + by) / 2 + (ny * t) / 2, 0));
  }
  return out;
}

/** A box from `a` to `b`, `w` by `d` in section. */
function rod(a: Vector3, b: Vector3, w: number, d: number): BufferGeometry {
  const dir = b.clone().sub(a);
  const len = dir.length();
  return new BoxGeometry(w, len, d)
    .applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** The snowboard, built regular: its base on the snow at y = 0, its nose toward -X (see render/boardPoses.ts). */
function buildBoard(outfit: Outfit): BufferGeometry {
  return buildSkiGeometry(boardType(outfit.board).model, boardGraphic(outfit.board, outfit.boardGraphic), 1).rotateY(Math.PI / 2);
}

/** Lower boot shell: a box that narrows and drops toward a rounded toe. */
function bootShell(): BufferGeometry {
  const g = new BoxGeometry(0.12, 0.095, 0.32, 3, 2, 8);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    const z = p.getZ(i);
    const toe = Math.max(0, (-z - 0.03) / 0.13);
    const heel = Math.max(0, (z - 0.11) / 0.05);
    if (y > 0) y -= 0.05 * toe * toe;
    x *= 1 - 0.28 * toe * toe - 0.15 * heel * heel;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g.translate(0, -0.046, -0.015);
}

/** The outfit's ski for the left (-1) or right (1) foot, in the foot frame (see render/skiModel.ts). */
function buildSki(o: Outfit, side: Side): BufferGeometry {
  return buildSkiGeometry(skiType(o.ski).model, skiGraphic(o.ski, o.skiGraphic), side).translate(0, -BODY.ankleHeight, -BODY.ankleBack);
}

/** Pole hanging down -Y from the grip at the origin. */
function buildPole(): BufferGeometry {
  return merge([
    paint(new CylinderGeometry(0.011, 0.008, 1.12, 6).translate(0, -0.56, 0), FIXED.poleShaft),
    paint(new CylinderGeometry(0.02, 0.018, 0.14, 8).translate(0, -0.02, 0), FIXED.poleDark),
    paint(new CylinderGeometry(0.045, 0.045, 0.012, 10).translate(0, -1.02, 0), FIXED.poleDark),
  ]);
}
