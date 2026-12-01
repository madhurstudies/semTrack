// /api/data with the local file store: auth, compare-and-set versions, conflict.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'semtrack-')));
for (const k of ['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'VERCEL']) delete process.env[k];
process.env.SESSION_SECRET = 's3cret';
const { sign } = await import('../lib/session.js');
const { GET, PUT } = await import('../api/data.js');
const cookie = `sid=${await sign('s3cret')}`;
const req = (method, body, c = cookie) => new Request('http://x/api/data', { method, headers: { cookie: c }, body: body && JSON.stringify(body) });
const data = { semesters: [] };

test('needs a session', async () => {
  assert.equal((await GET(req('GET', null, ''))).status, 401);
  assert.equal((await PUT(req('PUT', { base: 0, data }, 'sid=1.ab'))).status, 401);
});

test('versioned saves', async () => {
  assert.deepEqual(await (await GET(req('GET'))).json(), { version: 0, at: null, data: null });
  assert.equal((await (await PUT(req('PUT', { base: 0, data }))).json()).version, 1);
  const stale = await PUT(req('PUT', { base: 0, data: { semesters: [{}] } }));
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).version, 1);
  const got = await (await GET(req('GET'))).json();
  assert.equal(got.version, 1); assert.deepEqual(got.data, data);
  assert.equal((await PUT(req('PUT', { base: 1, data: { nope: 1 } }))).status, 400);
});
