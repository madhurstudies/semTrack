// lib/kv.js over a plain Redis connection (REDIS_URL), against a tiny fake RESP server: auth, MGET, the EVAL
// compare-and-set (emulated; real Lua runs on Redis), replies split across packets.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

const store = new Map(), seen = [];
const enc = v => v === null ? '$-1\r\n' : typeof v === 'number' ? `:${v}\r\n` : Array.isArray(v) ? `*${v.length}\r\n${v.map(enc).join('')}` : `$${Buffer.byteLength(v)}\r\n${v}\r\n`;
const server = net.createServer(sock => {
  let buf = '';
  sock.on('data', d => {
    buf += d;
    let reply = '';
    for (;;) { // parse one *N array of bulk strings
      const m = /^\*(\d+)\r\n/.exec(buf); if (!m) break;
      let at = m[0].length; const args = [];
      for (let k = 0; k < +m[1]; k++) {
        const h = /^\$(\d+)\r\n/.exec(buf.slice(at)); if (!h) break;
        const s = at + h[0].length; if (Buffer.byteLength(buf.slice(s)) < +h[1] + 2) break;
        args.push(buf.slice(s, s + +h[1])); at = s + +h[1] + 2;
      }
      buf = buf.slice(at); seen.push(args[0]);
      const [c, ...a] = args;
      let out;
      if (c === 'AUTH') out = a.at(-1) === 'pw' ? '+OK\r\n' : '-WRONGPASS bad\r\n';
      else if (c === 'MGET') out = enc(a.map(k => store.get(k) ?? null));
      else if (c === 'EVAL') { // KEYS doc ver snap, ARGV base doc
        const [, , , doc, ver, snap, base, body] = args; const v = Number(store.get(ver) ?? 0);
        if (v !== Number(base)) out = enc([0, v]);
        else { if (store.has(doc) && !store.has(snap)) store.set(snap, store.get(doc)); store.set(doc, body); store.set(ver, String(v + 1)); out = enc([1, v + 1]); }
      } else out = '-ERR unknown\r\n';
      reply += out;
    }
    const half = Math.floor(reply.length / 2); // send in two packets to exercise partial parsing
    if (reply) { sock.write(reply.slice(0, half)); setTimeout(() => sock.write(reply.slice(half)), 5); }
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
process.env.REDIS_URL = `redis://default:pw@127.0.0.1:${server.address().port}`;
const { getDoc, putDoc, resp } = await import('../lib/kv.js');

test('versioned doc over RESP', async () => {
  assert.deepEqual(await getDoc(), { version: 0, at: null, data: null });
  assert.deepEqual(await putDoc(0, { semesters: [] }), { ok: true, version: 1 });
  assert.deepEqual(await putDoc(0, { semesters: [1] }), { ok: false, version: 1 });
  const d = await getDoc();
  assert.equal(d.version, 1); assert.deepEqual(d.data, { semesters: [] });
  assert.equal(seen.filter(c => c === 'AUTH').length, seen.filter(c => c !== 'AUTH').length, 'auth on every connection');
});

test('auth failure is an error, not a hang', async () => {
  await assert.rejects(resp(['MGET', 'x'], `redis://default:nope@127.0.0.1:${server.address().port}`), /WRONGPASS/);
  server.close();
});
