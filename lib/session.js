// Stateless session: cookie = "<expiryMs>.<hex HMAC-SHA256(expiry)>". Web Crypto only, so it runs in edge middleware and Node.
// Rotate SESSION_SECRET to log out every device.
export const MAX_AGE = 7 * 24 * 3600;
const enc = new TextEncoder();
const key = secret => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function sign(secret, exp = Date.now() + MAX_AGE * 1000) {
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(String(exp))));
  return `${exp}.${[...sig].map(b => b.toString(16).padStart(2, '0')).join('')}`;
}

export async function verify(secret, token) {
  const [exp, sig] = String(token).split('.');
  if (!secret || !/^\d+$/.test(exp) || !/^[0-9a-f]{64}$/.test(sig ?? '') || +exp < Date.now()) return false;
  const bytes = new Uint8Array(sig.match(/../g).map(h => parseInt(h, 16)));
  return crypto.subtle.verify('HMAC', await key(secret), bytes, enc.encode(exp));
}

export const readCookie = request => request.headers.get('cookie')?.match(/(?:^|;\s*)sid=([^;]+)/)?.[1];
export const cookie = (value, maxAge) => `sid=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
