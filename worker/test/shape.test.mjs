// Carved skis on the marketplace (milestones 39 and 42), against the local Worker:
//   cd worker && npm run dev        (in one terminal)
//   node test/shape.test.mjs        (in another)
// A ski item and an outfit wearing custom skis can carry a shape; a bad
// shape, or one on a board or a jacket, is refused; an item shared without
// one (as older games share) comes back without one.
const API = process.env.API ?? 'http://localhost:8787';
let failures = 0;
const ok = (cond, what) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};
const tag = Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('');
async function post(body) {
  const res = await fetch(`${API}/v1/market?set=test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function find(word) {
  const res = await fetch(`${API}/v1/market?set=test&kind=all&sort=new&q=${word}`);
  return (await res.json()).items;
}

// A Park pair in the save format: 64 rows x 16 cells, Ink tops, Cobalt bases and walls.
const park = `W~1024A/1024W`;
const plank = `=65A//9A/9A/AAAA`;
const swallow = `=10A20J35A//5A4G/A2Z3x2ZA/XxAA`;
const lopsided = `~65A/30A35K/9A/9A/AAAA`;
const base = { type: 'park', name: `Shaper ${tag}`, data: park, look: '' };
// Milestone 42's finer form: `+`, 257 stations, 33 cuts in letter pairs (millimeters), four rocker letters and the camber.
const fine = `+=57AKUK197A//AoAZATAOALAIAGAEADACAB11AAABACADAEAGAIALAOATAZAo/13AAAEAXApBIApAXAE13AA/jahay`; // the Park "fine" preset (src/core/customSkis.ts)
const fineMax = `+~${'AB'.repeat(128)}A/${'BA'.repeat(128)}B/${'AAAB'.repeat(16)}AA/${'ABAA'.repeat(16)}AB/AAAAz`;

let r = await post({ ...base, kind: 'skis', title: `Carved ${tag}`, shape: swallow });
ok(r.status === 200 && typeof r.body?.id === 'string', 'a ski item with a shape is shared');
r = await post({ ...base, kind: 'skis', title: `Lopsided ${tag}`, shape: lopsided });
ok(r.status === 200, 'an asymmetric shape is shared');
r = await post({ ...base, kind: 'skis', title: `Fine ${tag}`, shape: fine });
ok(r.status === 200, "a milestone 42 shape (finer, with camber) is shared");
r = await post({ ...base, kind: 'skis', title: `FineMax ${tag}`, shape: fineMax });
ok(r.status === 200 && fineMax.length <= 700, `the longest milestone 42 shape (${fineMax.length} characters) is shared`);
r = await post({ ...base, kind: 'skis', title: `Plain ${tag}` });
ok(r.status === 200, 'a ski item without a shape (an older game) is shared');
r = await post({ ...base, kind: 'skis', title: `Plank ${tag}`, shape: '' });
ok(r.status === 200, 'an empty shape counts as none');

for (const [bad, what] of [
  ['=64A//9A/9A/AAAA', 'too few stations'],
  ['=65A/65A/9A/9A/AAAA', 'an outside edge after "="'],
  ['~65A//9A/9A/AAAA', 'no outside edge after "~"'],
  ['=65A//9A/9A/AAA', 'three rocker letters'],
  ['=65A//9A/9A/AAA!', 'a rocker letter that is not one'],
  ['#65A//9A/9A/AAAA', 'no symmetry mark'],
  ['=65A//9A/9A/AAAA/', 'an extra part'],
  ['+=256A//33AA/33AA/AAAAZ', 'too few fine stations'],
  ['+=257A//33A/33A/AAAAZ', 'single-letter fine cuts'],
  ['+=257A//33AA/33AA/AAAA', 'no camber letter'],
  ['+=65A//9A/9A/AAAA', "milestone 39's sizes after a +"],
  ['+='.padEnd(800, 'A'), 'a long fine one'],
  [42, 'a number'],
  ['='.padEnd(500, 'A'), 'a long one'],
]) {
  r = await post({ ...base, kind: 'skis', title: `Bad ${tag}`, shape: bad });
  ok(r.status === 400 && r.body?.error === 'shape', `a shape with ${what} is refused`);
}
r = await post({ kind: 'board', type: 'park', name: `Shaper ${tag}`, title: `Board ${tag}`, data: `W~480A/480W`, look: '', shape: plank });
ok(r.status === 400 && r.body?.error === 'shape', 'a board with a shape is refused');

const outfit = (skis) => JSON.stringify({ outfit: { ski: 'park', skiGraphic: 'custom-park-1' }, jacket: null, pants: null, skis, board: null });
r = await post({ kind: 'outfit', type: '', name: `Shaper ${tag}`, title: `Outfit ${tag}`, data: outfit(park), look: 'aaaaaaaaaaaaa000', shape: swallow });
ok(r.status === 200, 'an outfit wearing custom skis carries a shape');
r = await post({ kind: 'outfit', type: '', name: `Shaper ${tag}`, title: `Bare ${tag}`, data: outfit(null), look: 'aaaaaaaaaaaaa000', shape: swallow });
ok(r.status === 400 && r.body?.error === 'shape', 'an outfit without custom skis carrying a shape is refused');

const items = await find(tag);
const by = (title) => items.find((it) => it.title === title);
ok(by(`Carved ${tag}`)?.shape === swallow, 'the shape comes back with its item');
ok(by(`Lopsided ${tag}`)?.shape === lopsided, 'the asymmetric shape comes back');
ok(by(`Fine ${tag}`)?.shape === fine, 'the milestone 42 shape comes back');
ok(by(`Plain ${tag}`) && !('shape' in by(`Plain ${tag}`)), 'an item without a shape has no shape field');
ok(by(`Plank ${tag}`) && !('shape' in by(`Plank ${tag}`)), 'an empty shape is not sent back');
ok(by(`Outfit ${tag}`)?.shape === swallow, "the outfit's shape comes back");

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
