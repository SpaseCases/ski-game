// The score limits (milestone 44), against the local Worker:
//   cd worker && npm run dev        (in one terminal)
//   node test/score.test.mjs
// Cheats boards take combos to 1,000,000,000 and times from 1 s; clean boards keep 10,000,000 and 20 s.
const API = process.env.API ?? 'http://localhost:8787';
let failures = 0;
const name = `Sc${Math.random().toString(36).slice(2, 8)}`;
async function post(board, value) {
  const res = await fetch(`${API}/v1/post?set=test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ board, name, value, look: '' }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const posts = async (board, value) => {
  const r = await post(board, value);
  const ok = r.status === 200 && r.body?.posted === true;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${value} posts on ${board}`);
  if (!ok) failures++;
};
const refused = async (board, value) => {
  const ok = (await post(board, value)).status === 400;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${value} is refused on ${board}`);
  if (!ok) failures++;
};
await posts('test-cheats', 50_000_000);
await posts('test-cheats', 1_000_000_000);
await refused('test-cheats', 1_000_000_001);
await refused('test', 10_000_001);
await posts('slalom-sl-cheats', 5_000);
await refused('slalom-sl', 5_000);
process.exit(failures ? 1 : 0);
