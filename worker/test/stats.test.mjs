// The tracker's checks (milestone 38), against the local Worker:
//   cd worker && npm run dev        (in one terminal)
//   node test/stats.test.mjs        (in another; a second or two)
// Check-ins and visits on GET /v1/stats: bad ids and sets refused, a visit
// counts once today and all time, a check-in without one adds nothing, riding
// now counts each tab id once, the test set apart from the live one, and the
// answers stay tiny.
const API = process.env.API ?? 'http://localhost:8787';
let failures = 0;
const ok = (cond, what) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};
const tab = () => Array.from({ length: 10 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
async function stats(set, id, visit = false, extra = {}) {
  const url = new URL(`${API}/v1/stats`);
  if (set) url.searchParams.set('set', set);
  if (id !== null) url.searchParams.set('id', id);
  if (visit) url.searchParams.set('visit', '1');
  const res = await fetch(url, extra);
  const text = await res.text();
  return { status: res.status, size: text.length, body: text ? JSON.parse(text) : null };
}

const a = tab();
const b = tab();
ok((await stats('test', 'short')).status === 400, 'a malformed id is refused');
ok((await stats('test', null)).status === 400, 'no id is refused');
ok((await stats(null, a)).status === 400, 'no set is refused');
ok((await stats('test', a, false, { headers: { Origin: 'https://example.com' } })).status === 403, 'another site is refused');

const start = (await stats('test', a)).body;
ok(start && typeof start.now === 'number' && typeof start.today === 'number' && typeof start.all === 'number', 'a check-in answers now, today and all');
const live0 = (await stats('live', tab())).body;

const v = await stats('test', a, true);
ok(v.status === 200 && v.body.today === start.today + 1 && v.body.all === start.all + 1, 'a visit adds one today and one all time');
ok(v.size < 80, `the answer is tiny (${v.size} bytes)`);
const again = (await stats('test', a)).body;
ok(again.today === v.body.today && again.all === v.body.all, 'a check-in without a visit adds nothing');
ok(again.now === v.body.now, 'the same tab twice counts once riding now');

const withB = (await stats('test', b)).body;
ok(withB.now === again.now + 1, 'a second tab adds one riding now');

const live1 = (await stats('live', tab())).body;
ok(live1.today === live0.today && live1.all === live0.all, "the test set's visits leave the live counts alone");

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
