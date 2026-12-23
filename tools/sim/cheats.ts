// What counts as cheating (milestone 44): only the numbers the sim runs on and
// the cheats. Looks, camera, sound, weather, quality and the season's snow
// never mark a score. One PASS or FAIL line a case; exits 1 on any fail.
//   node tools/sim/cheats.ts

import { registerHooks } from 'node:module';

// christmas.ts imports its stylesheet and marks the page; node has neither.
registerHooks({
  load: (url, context, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)),
});
Object.assign(globalThis, {
  window: { location: { search: '?xmas=on' } },
  document: { documentElement: { classList: { add: () => {} } } },
});

const { CONFIG } = await import('../../src/config.ts');
const { CHEAT_IDS, configChanged, resetConfig, setCheat } = await import('../../src/sim/tuning.ts');
const { cheatsOn } = await import('../../src/sim/score.ts');
const { startChristmas } = await import('../../src/seasonal/christmas.ts');

let failures = 0;
function check(ok: boolean, what: string): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures++;
}

type Holder = Record<string, unknown>;

/** The first number inside `o`: the object holding it and its key. */
function firstNumber(o: Holder): [Holder, string] | null {
  for (const key in o) {
    const v = o[key];
    if (typeof v === 'number') return [o, key];
    if (typeof v === 'object' && v !== null) {
      const found = firstNumber(v as Holder);
      if (found) return found;
    }
  }
  return null;
}

/** Changes the first number at or under `path` in CONFIG, asks configChanged, and puts it back. */
function changes(path: string): boolean {
  const keys = path.split('.');
  const last = keys.pop()!;
  let parent = CONFIG as unknown as Holder;
  for (const k of keys) parent = parent[k] as Holder;
  const found: [Holder, string] | null = typeof parent[last] === 'number' ? [parent, last] : firstNumber(parent[last] as Holder);
  if (!found) throw new Error(`no number under ${path}`);
  const [holder, key] = found;
  const was = holder[key] as number;
  holder[key] = was + 1;
  const result = configChanged();
  holder[key] = was;
  return result;
}

check(!configChanged() && !cheatsOn(), 'nothing changed to begin with');

const LOOKS = [
  'camera', 'light', 'weather', 'sun', 'lights', 'snowFx', 'quality', 'audio', 'locker', 'carve', 'tips', 'debug', 'pad',
];
for (const path of LOOKS) check(!changes(path), `looks: ${path} doesn't count`);

const GAMEPLAY = [
  'sim', 'skier', 'air', 'landing', 'rails', 'bail', 'slalom', 'giantSlalom', 'skis', 'boards', 'cheats', 'score', 'checkpoints',
  'airbag', 'avalanche', 'lift', 'obstacleBox', 'dev.flight', 'dev.shot', 'mp.knock', 'mp.knockUp', 'mp.knockSpin',
  'render.brakeLean', 'render.brakeTwist', 'render.leanBodyShare', 'render.crouchAngulation', 'render.hipShift',
];
for (const path of GAMEPLAY) check(changes(path), `gameplay: ${path} counts`);
check(!configChanged(), 'and putting it back clears it');

for (const id of CHEAT_IDS) {
  setCheat(id, true);
  const on = cheatsOn();
  setCheat(id, false);
  check(on && !cheatsOn(), `cheat ${id}: on marks the score, off again doesn't`);
}

startChristmas();
check(!configChanged() && !cheatsOn(), "the season's snow doesn't count");

resetConfig();
check(!configChanged(), 'a reset leaves nothing changed');
process.exit(failures ? 1 : 0);
