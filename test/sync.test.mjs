// Browser sync (public/app/store.js) against the real /api/data handler, with two simulated devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'semtrack-sync-')));
for (const k of ['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'VERCEL']) delete process.env[k];
process.env.SESSION_SECRET = 's3cret';
const { sign } = await import('../lib/session.js');
const api = await import('../api/data.js');
const cookie = `sid=${await sign('s3cret')}`;

// A "device": its own localStorage and a fresh copy of store.js (query string defeats the module cache).
let n = 0;
async function device() {
  const mem = new Map();
  globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  globalThis.addEventListener ??= () => {};
  globalThis.dispatchEvent ??= () => {};
  globalThis.fetch = async (url, o = {}) => api[o.method ?? 'GET'](new Request('http://x/api/data', { ...o, headers: { ...o.headers, cookie } }));
  const store = await import(`../public/app/store.js?d=${++n}`);
  return { store, mem, use() { globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }; } };
}
const flush = () => new Promise(r => setTimeout(r, 1700)); // save() pushes after 1.5 s

test('first device pushes, second device takes the server copy, conflicts are detected', async () => {
  const a = await device();
  const da = a.store.load();
  assert.equal(da.semesters[0].subjects.length, 8, 'syllabus seeded');
  await a.store.pull();
  assert.equal(a.store.sync.state, 'synced');
  da.semesters[0].name = 'Sem 4 (A)';
  a.store.save(da); await flush();
  assert.equal(a.store.sync.state, 'synced');

  const b = await device();
  b.store.load(); // seeds locally, never synced
  assert.equal(await b.store.pull(), true, 'B replaced its local copy with the server one');
  b.use(); assert.equal(b.store.load().semesters[0].name, 'Sem 4 (A)');

  // both edit; B saves first, A then hits a conflict instead of overwriting
  const db = b.store.load(); db.semesters[0].name = 'B'; b.store.save(db); await flush();
  a.use(); da.semesters[0].name = 'A'; a.store.save(da); await flush();
  assert.equal(a.store.sync.state, 'conflict');
  assert.equal(await a.store.resolve(false), true, 'A takes the server copy');
  assert.equal(a.store.load().semesters[0].name, 'B');
});
