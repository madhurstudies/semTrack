// Local stand-in for Vercel (middleware + /api + public/ + vercel.json headers): npm run dev → http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

for (const line of fs.readFileSync('login.env', 'utf8').split('\n')) {
  const m = line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
  if (m) process.env[m[1]] ??= m[2];
}
process.env.SESSION_SECRET ??= crypto.randomUUID();

const { default: middleware } = await import('./middleware.js');
const api = { '/api/login': await import('./api/login.js'), '/api/logout': await import('./api/logout.js') };
const { headers: rules } = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const root = path.resolve('public');

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const url = new URL(req.url, 'http://localhost:3000');
  const request = new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });

  let r = await middleware(request) ?? await api[url.pathname]?.[req.method]?.(request);
  if (!r) {
    const file = path.join(root, path.normalize(url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname));
    r = file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile()
      ? new Response(fs.readFileSync(file), { headers: { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' } })
      : new Response('Not found', { status: 404 });
  }
  const headers = Object.fromEntries(r.headers);
  for (const rule of rules) if (new RegExp(`^${rule.source}$`).test(url.pathname)) for (const h of rule.headers) headers[h.key] = h.value;
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(3000, () => console.log('semTrack dev on http://localhost:3000'));
