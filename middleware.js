import { verify, readCookie } from './lib/session.js';

export const config = { matcher: ['/', '/index.html', '/app/:path*'] };

// /app/* needs a valid session; a logged-in visit to the login page skips to the app.
export default async function middleware(request) {
  const url = new URL(request.url);
  const authed = await verify(process.env.SESSION_SECRET, readCookie(request));
  if (url.pathname.startsWith('/app') && !authed) return Response.redirect(new URL('/', url), 302);
  if ((url.pathname === '/' || url.pathname === '/index.html') && authed) return Response.redirect(new URL('/app/', url), 302);
}
