// Session signing, login handler and middleware. No network.
import assert from 'node:assert/strict';
import { sign, verify } from '../lib/session.js';

const t = await sign('s3cret');
assert.equal(await verify('s3cret', t), true);
assert.equal(await verify('other', t), false, 'wrong secret');
assert.equal(await verify('s3cret', t.replace(/^\d/, d => (+d + 1) % 10)), false, 'tampered expiry');
assert.equal(await verify('s3cret', await sign('s3cret', Date.now() - 1)), false, 'expired');
assert.equal(await verify('s3cret', undefined), false);
assert.equal(await verify(undefined, t), false, 'missing secret fails closed');

Object.assign(process.env, { LOGIN_ID: 'me', LOGIN_PASSWORD: 'pw', SESSION_SECRET: 's3cret' });
const { POST } = await import('../api/login.js');
const login = (id, password) => POST(new Request('http://x/api/login', { method: 'POST', body: new URLSearchParams({ id, password }) }));
const ok = await login('me', 'pw');
assert.equal(ok.headers.get('location'), '/app/');
assert.match(ok.headers.get('set-cookie'), /^sid=\d+\.[0-9a-f]{64}; .*HttpOnly; Secure; SameSite=Strict/);
const bad = await login('me', 'nope');
assert.equal(bad.headers.get('location'), '/#bad');
assert.equal(bad.headers.get('set-cookie'), null);

const { default: mw } = await import('../middleware.js');
const sid = ok.headers.get('set-cookie').split(';')[0];
assert.equal((await mw(new Request('http://x/app/'))).headers.get('location'), 'http://x/');
assert.equal(await mw(new Request('http://x/app/', { headers: { cookie: sid } })), undefined);
assert.equal((await mw(new Request('http://x/', { headers: { cookie: sid } }))).headers.get('location'), 'http://x/app/');
console.log('ok');
