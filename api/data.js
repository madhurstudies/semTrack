import { verify, readCookie } from '../lib/session.js';
import { getDoc, putDoc } from '../lib/kv.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const guard = async (request, fn) => {
  if (!(await verify(process.env.SESSION_SECRET, readCookie(request)))) return json({ error: 'Signed out' }, 401);
  try { return await fn(); } catch (e) { return json({ error: e.message }, e.status ?? 500); }
};

export const GET = request => guard(request, async () => json(await getDoc()));

export const PUT = request => guard(request, async () => {
  const body = await request.text();
  if (body.length > 900_000) return json({ error: 'Data too large' }, 413);
  const { base, data } = JSON.parse(body);
  if (!Number.isInteger(base) || base < 0 || !data || !Array.isArray(data.semesters)) return json({ error: 'Bad request' }, 400);
  const r = await putDoc(base, data);
  return r.ok ? json({ version: r.version }) : json({ error: 'Conflict', version: r.version }, 409);
});
