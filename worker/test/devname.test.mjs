// The developer's reserved name (2026-12-11), against the local Worker:
//   cd worker && npm run dev        (in one terminal; worker/.dev.vars holds DEV_CODE=<a throwaway>)
//   DEV_CODE=<that throwaway> node test/devname.test.mjs
// The title's code check with a board name reserves that name. From then on
// that name, and look-alikes of it, can't post, save a look, share, delete a
// share or ride in a lobby without the code; other names are untouched. It
// reserves a random name each run (the local DevKey keeps the last one).
const API = process.env.API ?? 'http://localhost:8787';
const WS = API.replace(/^http/, 'ws');
const CODE = process.env.DEV_CODE;
if (!CODE) {
  console.log('Set DEV_CODE to the code in worker/.dev.vars');
  process.exit(1);
}
let failures = 0;
const ok = (cond, what) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};
async function call(method, path, body) {
  for (;;) {
    const res = await fetch(`${API}${path}?set=test`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 429) {
      console.log('     (rate limited: waiting a minute)');
      await new Promise((done) => setTimeout(done, 61_000));
      continue;
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
}
function hello(code, name, dev) {
  return new Promise((done) => {
    const ws = new WebSocket(`${WS}/v1/mp/join?code=${code}`);
    const t = setTimeout(() => done('timeout'), 5000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hi', name, outfit: '{}', token: Math.random().toString(36).slice(2, 12).padEnd(10, 'x'), ...(dev ? { dev } : {}) }));
    ws.onmessage = (e) => {
      if (typeof e.data === 'string' && e.data.includes('"welcome"')) {
        clearTimeout(t);
        ws.close();
        done('welcome');
      }
    };
    ws.onclose = (e) => {
      clearTimeout(t);
      done(e.code);
    };
  });
}

// Letters only (no l or doubled letters), so the look-alike below reads the same.
const letters = 'abcdefghijkmnopqrstuvwxyz';
let stem = '';
for (let i = 0; i < 6; i++) stem += letters[Math.floor(Math.random() * letters.length)];
stem = stem.replace(/(.)\1+/g, '$1');
const NAME = `Dv${stem}`;
const LOOKALIKE = `d_v ${stem.toUpperCase().replace(/o/gi, '0').replace(/e/gi, '3')}`;
const OTHER = `Ot${stem}x`;
const post = (name, code) => call('POST', '/v1/post', { board: 'test', name, value: 1000, look: '', ...(code ? { code } : {}) });
const look = (name, code) => call('PUT', '/v1/look', { name, outfit: '{}', skis: '{}', ...(code ? { code } : {}) });

ok((await post(NAME)).status === 200, 'before the claim, the name posts like any other');
ok((await call('POST', '/v1/market/dev', { code: 'not-the-code', name: NAME })).status === 403, 'a wrong code claims nothing');
ok((await post(NAME)).status === 200, 'so the name is still free');
ok((await call('POST', '/v1/market/dev', { code: CODE, name: NAME })).status === 200, "the developer's code check reserves the name");
ok((await post(NAME)).status === 403, 'now the name posts no score without the code');
ok((await post(NAME.toUpperCase())).status === 403, 'nor in other letter case');
ok((await post(LOOKALIKE)).status === 403, `nor a look-alike (${LOOKALIKE})`);
ok((await post(NAME, 'wrong-code')).status === 403, 'nor with a wrong code');
ok((await post(NAME, CODE)).status === 200, 'with the code it posts');
ok((await post(OTHER)).status === 200, 'another name posts as before');
ok((await look(NAME)).status === 403, 'a look saves under the name only with the code');
ok((await look(NAME, CODE)).status === 200, 'and does with it');
ok((await look(OTHER)).status === 200, 'another name saves a look as before');
const share = { kind: 'outfit', type: '', title: 'Name test', name: NAME, data: '{}', look: '' };
ok((await call('POST', '/v1/market', share)).status === 403, 'nobody shares under the name without the code');
ok((await call('POST', '/v1/market/delete', { id: 'abcdefghijklmnop', name: NAME })).status === 403, 'nor deletes its shares');

const lob = await call('POST', '/v1/mp/create', { map: 'park', title: 'Name test', open: true });
ok(lob.status === 200, 'a lobby is created');
const code = lob.body.code;
ok((await hello(code, NAME)) === 4403, 'the name is turned away from a lobby without the code (4403)');
ok((await hello(code, LOOKALIKE)) === 4403, 'and so is the look-alike');
ok((await hello(code, NAME, 'wrong-code')) === 4403, 'and the name with a wrong code');
ok((await hello(code, NAME, CODE)) === 'welcome', 'with the code the name rides');
ok((await hello(code, OTHER)) === 'welcome', 'another name rides as before');

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
