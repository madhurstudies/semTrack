// Local stand-in for Vercel (middleware + /api + public/ + vercel.json headers): npm run dev → http://localhost:3000
// npm run sandbox (SANDBOX=1): 127.0.0.1 only, no login, env.js says SANDBOX = true, so the app uses separate demo storage.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const SANDBOX = process.env.SANDBOX === '1';
let middleware = () => null, api = {};
if (!SANDBOX) {
  for (const line of fs.readFileSync('login.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
    if (m) process.env[m[1]] ??= m[2];
  }
  process.env.SESSION_SECRET ??= crypto.randomUUID();
  ({ default: middleware } = await import('./middleware.js'));
  api = { '/api/login': await import('./api/login.js'), '/api/logout': await import('./api/logout.js'), '/api/data': await import('./api/data.js') };
}
const { headers: rules } = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const root = path.resolve('public');

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const url = new URL(req.url, 'http://localhost');
  const request = new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });

  let r = await middleware(request) ?? await api[url.pathname]?.[req.method]?.(request);
  if (!r && SANDBOX && url.pathname === '/app/env.js') r = new Response('export const SANDBOX = true;\n', { headers: { 'Content-Type': 'text/javascript' } });
  if (!r && SANDBOX && (url.pathname === '/' || url.pathname.startsWith('/api/'))) r = Response.redirect(new URL('/app/', url), 302); // no login page, no sign out
  if (!r) {
    const file = path.join(root, path.normalize(url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname));
    r = file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
      ? new Response(fs.readFileSync(file), { headers: { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' } })
      : new Response('Not found', { status: 404 });
  }
  const headers = { ...Object.fromEntries(r.headers), 'Cache-Control': 'no-store' }; // never serve a stale module while editing
  for (const rule of rules) if (new RegExp(`^${rule.source}$`).test(url.pathname)) for (const h of rule.headers) headers[h.key] = h.value;
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(...(SANDBOX ? [Number(process.env.PORT) || 3001, '127.0.0.1'] : [3000, '127.0.0.1']), function () {
  const { address, port } = this.address();
  console.log(`semTrack ${SANDBOX ? 'sandbox' : 'dev'} on http://${address}:${port}`);
});
