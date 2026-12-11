import { CONFIG } from '../config.ts';
import { loopTiming } from '../core/loop.ts';
import { readStored, writeStored } from '../core/storage.ts';

/**
 * Small frame-rate readout for checking performance on real hardware.
 * Clicking it (or `?perf` in the address) opens the detailed readout for
 * finding stutter on a Chromebook: frame times (average, 95th percentile,
 * worst), long frames over 33 and 50 ms in the last 10 seconds, the work
 * the game's own code did each frame (all of it, and the sim's part), the
 * world pass's draw calls, triangles and shader programs, the JS heap and
 * how often it dropped (a garbage collection), in a lobby the network (the
 * ping, messages and kB a second each way, and the other riders' delay,
 * jitter and frames drawn late), and a graph of the last 240 frames with
 * lines at 60 and 30 fps. It remembers being open.
 *
 * Per frame it only stores a number in a fixed ring; the text and graph
 * are redrawn every CONFIG.debug.fpsInterval s, so it allocates nothing
 * per frame (it's in tools/vite/obfuscate.js's EXCLUDE for that reason).
 */
export interface FpsMeter {
  /** Call once per rendered frame with that frame's duration in seconds. */
  frame(frameTime: number): void;
  /** Where the detailed readout reads draw calls, triangles and programs (the renderer's `info`). */
  setInfo(info: RenderInfo): void;
  /** Where the detailed readout reads its network line (multiplayer's ping and traffic, or null outside a lobby); asked only when the text redraws. */
  setNet(net: () => string | null): void;
}

/** The parts of WebGLRenderer's `info` the readout shows. */
export interface RenderInfo {
  render: { calls: number; triangles: number };
  programs: unknown[] | null;
}

const KEY = 'parkLaps.perf.v1';
/** Frames in the graph and the percentile ring. */
const RING = 240;
/** Seconds of long frames counted (one bucket per second). */
const LONG_SECONDS = 10;

export function mountFpsMeter(hud: HTMLElement): FpsMeter {
  const el = document.createElement('div');
  el.className = 'fps';
  el.title = 'Frame-time readout: click for details';
  hud.appendChild(el);
  const line = document.createElement('div');
  const more = document.createElement('div');
  more.className = 'fps-more';
  const graph = document.createElement('canvas');
  graph.className = 'fps-graph';
  graph.width = RING;
  graph.height = 50;
  el.append(line, more, graph);

  let detailed = false;
  try {
    detailed = new URLSearchParams(window.location.search).has('perf') || readStored(KEY) === '1';
  } catch {
    detailed = false;
  }
  const show = (on: boolean): void => {
    detailed = on;
    el.classList.toggle('fps-open', on);
    more.hidden = !on;
    graph.hidden = !on;
    loopTiming.on = on;
    writeStored(KEY, on ? '1' : '0');
  };
  show(detailed);
  // The HUD lets clicks through to the game view (which orbits on a drag); the readout keeps its own.
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    show(!detailed);
  });

  let info: RenderInfo | null = null;
  let net: (() => string | null) | null = null;
  let frames = 0;
  let elapsed = 0;
  let worst = 0;
  let work = 0;
  let sim = 0;
  const ring = new Float32Array(RING);
  const sorted = new Float32Array(RING);
  let head = 0;
  let filled = 0;
  // Long frames per second, over the last LONG_SECONDS.
  const over33 = new Uint16Array(LONG_SECONDS);
  const over50 = new Uint16Array(LONG_SECONDS);
  let bucket = 0;
  let bucketTime = 0;
  let heapLast = 0;
  let heapDrops = 0;
  const ctx = graph.getContext('2d');

  function drawGraph(): void {
    if (!ctx) return;
    const h = graph.height;
    // 50 ms fills the height.
    const scale = h / 50;
    ctx.clearRect(0, 0, RING, h);
    ctx.fillStyle = 'rgb(20 32 48 / 0.35)';
    ctx.fillRect(0, 0, RING, h);
    for (let i = 0; i < filled; i++) {
      const ms = ring[(head - filled + i + RING) % RING]!;
      ctx.fillStyle = ms > 33.4 ? '#ff5a4f' : ms > 17.5 ? '#ffc23d' : '#7fe08a';
      const bar = Math.min(h, ms * scale);
      ctx.fillRect(RING - filled + i, h - bar, 1, bar);
    }
    ctx.fillStyle = 'rgb(255 255 255 / 0.7)';
    ctx.fillRect(0, Math.round(h - 16.7 * scale), RING, 1);
    ctx.fillRect(0, Math.round(h - 33.3 * scale), RING, 1);
  }

  return {
    setInfo(i: RenderInfo): void {
      info = i;
    },
    setNet(n: () => string | null): void {
      net = n;
    },
    frame(frameTime: number): void {
      frames++;
      elapsed += frameTime;
      if (frameTime > worst) worst = frameTime;
      if (detailed) {
        const ms = frameTime * 1000;
        ring[head] = ms;
        head = (head + 1) % RING;
        if (filled < RING) filled++;
        work += loopTiming.work;
        sim += loopTiming.sim;
        if (ms > 33.4) over33[bucket]!++;
        if (ms > 50) over50[bucket]!++;
        bucketTime += frameTime;
        if (bucketTime >= 1) {
          bucketTime -= 1;
          bucket = (bucket + 1) % LONG_SECONDS;
          over33[bucket] = 0;
          over50[bucket] = 0;
        }
      }
      if (elapsed < CONFIG.debug.fpsInterval) return;

      const fps = Math.round(frames / elapsed);
      const avgMs = ((elapsed / frames) * 1000).toFixed(1);
      const worstMs = (worst * 1000).toFixed(1);
      if (!detailed) {
        line.textContent = `${fps} fps · ${avgMs} ms avg · ${worstMs} ms worst`;
      } else {
        sorted.set(ring);
        const live = sorted.subarray(0, filled).sort();
        const p95 = filled > 0 ? live[Math.min(filled - 1, Math.floor(filled * 0.95))]! : 0;
        let long33 = 0;
        let long50 = 0;
        for (let i = 0; i < LONG_SECONDS; i++) {
          long33 += over33[i]!;
          long50 += over50[i]!;
        }
        line.textContent = `${fps} fps · ${avgMs} avg · ${p95.toFixed(1)} p95 · ${worstMs} worst (ms)`;
        let text = `work ${(work / frames).toFixed(1)} ms (sim ${(sim / frames).toFixed(1)}) · over 33 ms: ${long33}, over 50 ms: ${long50} in 10 s`;
        if (info) text += `\ndraws ${info.render.calls} · ${(info.render.triangles / 1000).toFixed(0)}k tris · ${info.programs?.length ?? 0} shaders`;
        const mem = (performance as { memory?: { usedJSHeapSize: number } }).memory;
        if (mem) {
          const used = mem.usedJSHeapSize;
          if (used < heapLast) heapDrops++;
          heapLast = used;
          text += ` · heap ${(used / 1048576).toFixed(0)} MB, ${heapDrops} drops`;
        }
        const netLine = net?.();
        if (netLine) text += `\n${netLine}`;
        more.textContent = text;
        drawGraph();
      }
      frames = 0;
      elapsed = 0;
      worst = 0;
      work = 0;
      sim = 0;
    },
  };
}
