// The developer's leaderboard removals and code change (2026-12-08), against the local Worker:
//   cd worker && npm run dev        (in one terminal; worker/.dev.vars holds DEV_CODE=<a throwaway>)
//   DEV_CODE=<that throwaway> node test/dev.test.mjs
// A removal needs the code and takes the name's entry off that board only;
// a changed code works everywhere the old one did (a one-letter code too),
// the old one stops, an empty new code is refused, and the code is put back at the end. The
// code's rate limit makes it wait out a minute or two (about 2 minutes in all).
const API = process.env.API ?? 'http://localhost:8787';
const FIRST = process.env.DEV_CODE;
if (!FIRST) {
  console.log('Set DEV_CODE to the code in worker/.dev.vars');
  process.exit(1);
}
let failures = 0;
const ok = (cond, what) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};
async function call(method, path, params = {}, body) {
  for (;;) {
    const r = await once(method, path, params, body);
    if (r.status !== 429) return r;
    // The code's rate limit (10 tries a minute per address): wait out the minute.
    console.log('     (rate limited: waiting a minute)');
    await new Promise((done) => setTimeout(done, 61_000));
  }
}
async function once(method, path, params, body) {
  const url = new URL(`${API}${path}`);
  url.searchParams.set('set', 'test');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const name = `Dt${Math.random().toString(36).slice(2, 8)}`;
const post = (board, value) => call('POST', '/v1/post', {}, { board, name, value, look: '' });
const has = async (board) => (await call('GET', '/v1/entry', { board, name })).body.entry !== null;

ok((await post('test', 1234)).status === 200, 'a score posts on the Test slope');
ok((await post('test-cheats', 999)).status === 200, 'and on its cheats board');
ok((await call('POST', '/v1/dev/remove', {}, { board: 'test', name, code: 'wrong-code-here' })).status === 403, 'a removal with the wrong code is refused');
ok(await has('test'), 'and the entry is still there');
ok((await call('POST', '/v1/dev/remove', {}, { board: 'nope', name, code: FIRST })).status === 400, 'an unknown board is refused');
const removed = await call('POST', '/v1/dev/remove', {}, { board: 'test', name: name.toLowerCase(), code: FIRST });
ok(removed.status === 200, 'the developer removes the entry (the name in any case)');
ok(!(await has('test')), 'the entry is gone from the board');
ok(await has('test-cheats'), 'the cheats board keeps its own entry');
ok((await call('POST', '/v1/dev/remove', {}, { board: 'test', name, code: FIRST })).status === 200, 'removing a name with no entry is fine');

const NEXT = `changed-${Math.random().toString(36).slice(2, 10)}`;
ok((await call('POST', '/v1/dev/code', {}, { code: FIRST, next: '' })).status === 400, 'an empty new code is refused');
ok((await call('POST', '/v1/dev/code', {}, { code: FIRST, next: ' padded-code ' })).status === 400, 'a new code with spaces at the ends is refused');
ok((await call('POST', '/v1/dev/code', {}, { code: 'wrong-code-here', next: NEXT })).status === 403, 'a change with the wrong code is refused');
ok((await call('POST', '/v1/market/dev', {}, { code: FIRST })).status === 200, 'the first code still works after the refusals');
ok((await call('POST', '/v1/dev/code', {}, { code: FIRST, next: NEXT })).status === 200, 'the developer changes the code');
ok((await call('POST', '/v1/market/dev', {}, { code: FIRST })).status === 403, 'the old code no longer works');
ok((await call('POST', '/v1/market/dev', {}, { code: NEXT })).status === 200, 'the new code works on the title check');
ok((await call('POST', '/v1/dev/remove', {}, { board: 'test-cheats', name, code: NEXT })).status === 200, 'and for removals');
ok(!(await has('test-cheats')), 'which take the cheats entry off too');
ok((await call('GET', '/v1/dev/reset', { key: 'anything-at-all-123' })).status === 403, 'the reset route is shut without DEV_RESET');
ok((await call('POST', '/v1/dev/code', {}, { code: NEXT, next: 'x' })).status === 200, 'a one-letter code is taken');
ok((await call('POST', '/v1/market/dev', {}, { code: 'x' })).status === 200, 'and works');
ok((await call('POST', '/v1/dev/code', {}, { code: 'x', next: FIRST })).status === 200, 'the code is put back');
ok((await call('POST', '/v1/market/dev', {}, { code: FIRST })).status === 200, 'and the first code works again');

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
