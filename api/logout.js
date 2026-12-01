import { cookie } from '../lib/session.js';

export const POST = () => new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': cookie('', 0) } });
