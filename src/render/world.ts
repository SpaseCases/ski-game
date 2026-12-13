import { Group, InstancedMesh, Mesh, type Camera, type Material, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { CONFIG } from '../config.ts';
import type { SnowBudget } from '../core/settings.ts';
import type { BuiltMap } from '../maps/build.ts';
import { thinDecor } from '../maps/decor.ts';
import type { RunState } from '../sim/checkpoints.ts';
import type { RaceState } from '../sim/race.ts';
import { AvalancheView } from './avalancheView.ts';
import { ChairliftView } from './chairlifts.ts';
import { ExpressLiftView } from './expressLift.ts';
import { LightPools } from './lightPools.ts';
import { clothTime } from './cloth.ts';
import { SmokeView } from './smoke.ts';
import { SnowFx } from './snowFx.ts';
import { CheckpointView } from './checkpointMeshes.ts';
import { DistanceCuller } from './culling.ts';
import { createDecor, setWindowGlow } from './decor.ts';
import { compileEverything } from './scene.ts';
import { createFeatureMeshes } from './features.ts';
import { SlalomView } from './slalomView.ts';
import { StartGateView } from './startGates.ts';
import { TerrainView } from './terrainMesh.ts';
import type { WeatherLook } from './weather.ts';

/**
 * Everything drawn for one map: the snow, the features on it, start gates,
 * slalom poles, flags and the finishes, and the decoration. Added to the
 * scene as one group, and freed in one go when another map is picked. The
 * snow is built around the camera as it moves, and decoration past the
 * camera's view range is hidden.
 */
export class WorldView {
  readonly group = new Group();
  private readonly built: BuiltMap;
  private readonly terrain: TerrainView;
  private readonly startView: StartGateView;
  private readonly slalomView: SlalomView | null;
  private readonly checkpointView: CheckpointView;
  private readonly lifts: ChairliftView;
  /** The chairlift riders can take (milestone 17), or null. */
  private readonly express: ExpressLiftView | null;
  private readonly smoke: SmokeView;
  /** Avalanches' crack lines and running fronts (milestone 21), or null on a map without zones. */
  private readonly avalanches: AvalancheView | null;
  /** Spray, tracks, sparks and blowing snow (see render/snowFx.ts); rebuilt for another quality preset. */
  snow: SnowFx;
  /** Night lights: the lamps' and headlamp's pools of light, and the lamps' halos. */
  readonly lights: LightPools;
  private look: WeatherLook | null = null;
  private decor: Group;
  /** Where the camera was last (view()), for placing the moving chairs near it. */
  private camX = 0;
  private camZ = 0;
  private range = 0;
  private culler = new DistanceCuller();

  /** `density`: the share of scenery decoration to draw (see decorDensity); `range`: how far the camera sees (m); `fx`: the snow effects' budget. */
  constructor(built: BuiltMap, density: number, range: number, fx: SnowBudget) {
    this.built = built;
    this.group.matrixAutoUpdate = false;
    const { map, hf, starts, course, race } = built;
    this.terrain = new TerrainView(hf, map.terrain.seed);
    this.group.add(still(this.terrain.group));
    this.group.add(createFeatureMeshes(hf, course.rails));
    this.startView = new StartGateView(starts, hf);
    this.group.add(this.startView.group);
    this.slalomView = race && race.gates.length > 0 ? new SlalomView(race, hf) : null;
    if (this.slalomView) this.group.add(...this.slalomView.meshes);
    this.decor = still(createDecor(thinDecor(built.decor, density), map.features, hf, this.culler, range > CONFIG.quality.treeDetail));
    this.group.add(this.decor);
    this.checkpointView = new CheckpointView(map, hf);
    this.group.add(this.checkpointView.group);
    this.lifts = new ChairliftView(built.decor.lines, hf);
    this.group.add(this.lifts.group);
    this.express = course.lifts ? new ExpressLiftView(course.lifts, hf) : null;
    if (this.express) this.group.add(this.express.group);
    this.smoke = new SmokeView(map.features, hf);
    if (this.smoke.mesh) this.group.add(this.smoke.mesh);
    this.avalanches = course.avalanches ? new AvalancheView(course.avalanches, hf) : null;
    if (this.avalanches) this.group.add(this.avalanches.group);
    this.snow = new SnowFx(built, fx);
    this.group.add(this.snow.group);
    this.lights = new LightPools(built.decor, hf);
    if (this.lights.halos) this.group.add(this.lights.halos);
  }

  /** The weather's part in the world: falling and blowing snow, and the night lights. */
  setWeather(look: WeatherLook): void {
    this.look = look;
    this.snow.setWeather(look.def.fx);
    this.lights.setStrength(look.def.lamps);
    setWindowGlow(look.def.windows);
  }

  /** Redraws for another quality preset: the decoration's density, far trees if it sees past CONFIG.quality.treeDetail, and the snow effects' budget. */
  setQuality(density: number, range: number, fx: SnowBudget): void {
    this.snow.dispose();
    this.snow = new SnowFx(this.built, fx);
    this.group.add(this.snow.group);
    if (this.look) this.snow.setWeather(this.look.def.fx);
    this.culler.attachAll();
    this.group.remove(this.decor);
    // The decoration's materials are module-level and the new decoration draws with them again:
    // disposing them would free their shader programs and recompile them mid-ride (an Auto step's hitch).
    disposeTree(this.decor, false);
    this.culler = new DistanceCuller();
    this.decor = still(createDecor(thinDecor(this.built.decor, density), this.built.map.features, this.built.hf, this.culler, range > CONFIG.quality.treeDetail));
    this.group.add(this.decor);
  }

  /**
   * Builds the snow and shows the decoration within `range` of the camera
   * at (x, z). `snap`: the camera just jumped to a new spot, so every
   * missing chunk near it is built now (the rest follow a few a frame);
   * `all`: build every missing chunk now.
   */
  view(x: number, z: number, range: number, snap: boolean, all = false): void {
    this.camX = x;
    this.camZ = z;
    this.range = range;
    const t = CONFIG.render.terrain;
    this.terrain.update(x, z, range, all ? Infinity : t.chunksPerFrame, snap ? t.snapRange : 0);
    this.culler.update(x, z, range, CONFIG.quality.treeDetail);
  }

  /**
   * Compiles every shader program `scene` (with this map in it) can draw,
   * with every decoration tile attached for the moment (the next view()
   * detaches the far ones again) and every hidden object shown for the
   * moment (scene.ts compileEverything: the avalanche, spray, night lights,
   * a spare name tag), so none compiles mid-ride the first time something
   * comes into view.
   * Resolves once they're ready (with KHR_parallel_shader_compile the
   * compiling runs alongside; without it, it's done before this returns).
   */
  warm(renderer: WebGLRenderer, camera: Camera, scene: Scene): Promise<unknown> {
    this.culler.attachAll();
    return compileEverything(renderer, scene, camera);
  }

  /** `alpha`: how far through the sim's last step this frame is drawn (the lift's chairs move with the sim's clock). */
  update(run: RunState, race: RaceState | null, frameTime: number, alpha = 1): void {
    this.startView.update(this.built.race, race);
    this.slalomView?.update(race);
    this.checkpointView.update(run, this.built.hf, frameTime);
    this.lifts.update(frameTime, this.camX, this.camZ, this.range);
    this.express?.update(alpha, this.camX, this.camZ, this.range);
    this.smoke.update(frameTime, this.camX, this.camZ, this.range);
    this.avalanches?.update(frameTime);
    clothTime.value += frameTime;
  }

  /** Frees every geometry and material. Shared materials just get rebuilt the next time they're drawn. */
  dispose(): void {
    this.lights.dispose();
    this.culler.attachAll();
    this.group.removeFromParent();
    disposeTree(this.group);
  }
}

/** Marks a group that never moves, all the way down: its matrices stay identity and are never recomputed. */
function still(group: Group): Group {
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
  });
  return group;
}

/** Frees every mesh's geometry under `root` (and instance buffers), and its materials unless `materials` is false. */
function disposeTree(root: Object3D, materials = true): void {
  const used = new Set<Material>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    // Instance matrices and colors live on the mesh, not the geometry.
    if (o instanceof InstancedMesh) o.dispose();
    if (materials) for (const m of Array.isArray(o.material) ? o.material : [o.material]) used.add(m as Material);
  });
  for (const m of used) m.dispose();
}
