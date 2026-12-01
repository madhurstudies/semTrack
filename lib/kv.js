// Server storage for the one user's data document. Redis, reached either over Upstash's REST API (KV_REST_API_*) or
// over a plain Redis connection string (REDIS_URL, e.g. Vercel's Redis integration), with no SDK; in local
// development without those env vars, a JSON file in .data/. Writes are compare-and-set on a version number,
// and the first write of each day keeps the previous document as a 30-day snapshot.
import fs from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';

const URL_ = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const REDIS_URL = process.env.REDIS_URL ?? process.env.KV_URL;
const DOC = 'semtrack:doc', VER = 'semtrack:ver';
const fail = (message, status) => Object.assign(new Error(message), { status });

async function redis(cmd) {
  if (!(URL_ && TOKEN)) return resp(cmd);
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw fail(`storage: ${j.error ?? r.status}`, 502);
  return j.result;
}

// Minimal RESP client: one connection per call (a request makes one or two calls), AUTH from the URL, then the command.
export function resp(cmd, url = REDIS_URL) {
  const u = new URL(url);
  const enc = a => `*${a.length}\r\n` + a.map(x => { const b = Buffer.from(String(x)); return `$${b.length}\r\n${b}\r\n`; }).join('');
  const pre = [];
  if (u.password) pre.push(u.username && u.username !== 'default' ? ['AUTH', decodeURIComponent(u.username), decodeURIComponent(u.password)] : ['AUTH', decodeURIComponent(u.password)]);
  if (u.pathname.length > 1) pre.push(['SELECT', u.pathname.slice(1)]);
  return new Promise((resolve, reject) => {
    const opts = { host: u.hostname, port: Number(u.port) || 6379, servername: u.hostname };
    const sock = u.protocol === 'rediss:' ? tls.connect(opts) : net.connect(opts);
    let buf = Buffer.alloc(0), want = pre.length + 1;
    const out = [];
    const done = (err, v) => { sock.destroy(); err ? reject(fail(`storage: ${err}`, 502)) : resolve(v); };
    sock.setTimeout(8000, () => done('timeout'));
    sock.on('error', e => done(e.message));
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (let r; want && (r = parse(buf, 0)); ) {
        buf = buf.subarray(r.end); want--;
        if (r.value instanceof Error) return done(r.value.message);
        out.push(r.value);
      }
      if (!want) done(null, out.at(-1));
    });
    sock.write([...pre, cmd].map(enc).join(''));
  });
}
// Parses one RESP value at i; returns { value, end } or null when the buffer is incomplete.
function parse(b, i) {
  const nl = b.indexOf('\r\n', i);
  if (nl < 0) return null;
  const t = String.fromCharCode(b[i]), line = b.toString('utf8', i + 1, nl), next = nl + 2;
  if (t === '+') return { value: line, end: next };
  if (t === '-') return { value: new Error(line), end: next };
  if (t === ':') return { value: Number(line), end: next };
  if (t === '$') { const n = Number(line); if (n < 0) return { value: null, end: next }; if (b.length < next + n + 2) return null; return { value: b.toString('utf8', next, next + n), end: next + n + 2 }; }
  if (t === '*') {
    const n = Number(line); if (n < 0) return { value: null, end: next };
    const arr = []; let at = next;
    for (let k = 0; k < n; k++) { const r = parse(b, at); if (!r) return null; arr.push(r.value); at = r.end; }
    return { value: arr, end: at };
  }
  return { value: new Error(`bad reply ${t}`), end: next };
}
const CAS = `local v = tonumber(redis.call('GET', KEYS[2]) or '0')
if v ~= tonumber(ARGV[1]) then return {0, v} end
local cur = redis.call('GET', KEYS[1])
if cur then redis.call('SET', KEYS[3], cur, 'NX', 'EX', 2592000) end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], v + 1)
return {1, v + 1}`;

const FILE = '.data/store.json';
const local = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { version: 0, doc: null }; } };
const mode = () => ((URL_ && TOKEN) || REDIS_URL ? 'redis' : process.env.VERCEL ? null : 'file');

// → { version, at, data } (version 0 and data null when nothing is stored yet)
export async function getDoc() {
  const m = mode();
  if (!m) throw fail('Server storage is not set up', 503);
  const [doc, ver] = m === 'redis' ? await redis(['MGET', DOC, VER]) : [local().doc, local().version];
  const d = doc ? JSON.parse(doc) : null;
  return { version: Number(ver) || 0, at: d?.at ?? null, data: d?.data ?? null };
}

// Saves when `base` is the stored version. → { ok: true, version } or { ok: false, version: current }
export async function putDoc(base, data) {
  const m = mode();
  if (!m) throw fail('Server storage is not set up', 503);
  const doc = JSON.stringify({ at: new Date().toISOString(), data });
  if (m === 'redis') {
    const [ok, version] = await redis(['EVAL', CAS, '3', DOC, VER, `semtrack:snap:${new Date().toISOString().slice(0, 10)}`, String(base), doc]);
    return { ok: ok === 1, version };
  }
  const cur = local();
  if (cur.version !== base) return { ok: false, version: cur.version };
  fs.mkdirSync('.data', { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ version: base + 1, doc }));
  return { ok: true, version: base + 1 };
}
