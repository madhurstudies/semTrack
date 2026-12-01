import { createHash, timingSafeEqual } from 'node:crypto';
import { sign, cookie, MAX_AGE } from '../lib/session.js';

const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a ?? '')).digest(), createHash('sha256').update(b).digest());

export async function POST(request) {
  const { LOGIN_ID, LOGIN_PASSWORD, SESSION_SECRET } = process.env;
  if (!LOGIN_ID || !LOGIN_PASSWORD || !SESSION_SECRET) return new Response('Server not configured', { status: 500 });
  const form = await request.formData().catch(() => new FormData());
  // Check both fields every time so timing doesn't reveal which one was wrong.
  const ok = [same(form.get('id'), LOGIN_ID), same(form.get('password'), LOGIN_PASSWORD)].every(Boolean);
  if (!ok) {
    // ponytail: per-request delay only; stateless functions can't count attempts. Add a KV-backed lockout if the URL leaks.
    await new Promise(r => setTimeout(r, 1500));
    return new Response(null, { status: 303, headers: { Location: '/#bad' } });
  }
  return new Response(null, { status: 303, headers: { Location: '/app/', 'Set-Cookie': cookie(await sign(SESSION_SECRET), MAX_AGE) } });
}
