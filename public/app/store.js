// Browser persistence, server sync and the app clock. localStorage is the working copy (fast, offline); every save is
// pushed to /api/data with the server version it was based on, so a stale device can never overwrite newer data.
// In sandbox mode storage is separate, nothing syncs, and the date can be moved.
import { SANDBOX } from './env.js';
import { normalize, todayISO, isDate } from './core.js';
import { seedSyllabus } from './syllabus.js';

export { SANDBOX };
const KEY = SANDBOX ? 'semtrack:sandbox' : 'semtrack:v1'; // v1 key kept: normalize() migrates its contents
const META = `${KEY}:meta`; // { base: server version the local copy is based on, dirty: unsaved local changes }
const TODAY_KEY = 'semtrack:sandbox:today';

const read = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } };
let meta = read(META, { base: 0, dirty: localStorage.getItem(KEY) != null }); // existing data before sync: push it
const setMeta = m => { meta = { ...meta, ...m }; localStorage.setItem(META, JSON.stringify(meta)); };

export function load() {
  const raw = localStorage.getItem(KEY);
  let data;
  try { data = normalize(JSON.parse(raw)); } catch {
    if (raw) localStorage.setItem(`${KEY}:corrupt:${Date.now()}`, raw); // never silently drop unreadable data
    data = normalize(null);
  }
  if (seedSyllabus(data)) save(data);
  last = JSON.stringify(data);
  return data;
}
let last = null;
// The data as last saved, as JSON: an undo restores it (semester.js / home.js take it before saving a change).
export const snapshot = () => last;
export function save(data) {
  last = JSON.stringify(data);
  localStorage.setItem(KEY, last);
  if (SANDBOX) return;
  setMeta({ dirty: true });
  clearTimeout(timer); timer = setTimeout(push, 1500);
  setState('pending');
}
export const today = () => { const t = SANDBOX && localStorage.getItem(TODAY_KEY); return isDate(t) ? t : todayISO(); };
export const setToday = d => { if (SANDBOX) d ? localStorage.setItem(TODAY_KEY, d) : localStorage.removeItem(TODAY_KEY); };

// ---------- sync ----------
// state: sandbox | idle | pending | saving | synced | offline | conflict | signedout | local (server storage not set up)
export const sync = { state: SANDBOX ? 'sandbox' : 'idle', at: null, server: null };
let timer = null, busy = false;
const setState = (state, extra = {}) => { Object.assign(sync, { state }, extra); dispatchEvent(new Event('syncstate')); };
const api = (method, body) => fetch('/api/data', { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), cache: 'no-store' });
const fromStatus = s => (s === 401 ? 'signedout' : s === 503 ? 'local' : 'offline');

async function push(force = false) {
  if (SANDBOX || busy || (!meta.dirty && !force)) return;
  busy = true; setState('saving');
  try {
    const r = await api('PUT', { base: meta.base, data: JSON.parse(localStorage.getItem(KEY)) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setMeta({ base: j.version, dirty: false }); setState('synced', { at: new Date() }); }
    else if (r.status === 409) setState('conflict', { server: j.version });
    else setState(fromStatus(r.status));
  } catch { setState('offline'); }
  busy = false;
}

// Page start (and the Sync button): take the server copy when it is newer and nothing is unsaved here; push local
// changes otherwise. Returns true when local data was replaced (the caller reloads).
export async function pull() {
  if (SANDBOX || busy) return false;
  busy = true;
  try {
    const r = await api('GET');
    if (!r.ok) { setState(fromStatus(r.status)); return false; }
    const { version, data } = await r.json();
    if (version === meta.base || !data || version < meta.base) { // up to date, server empty, or server reset
      if (version !== meta.base) setMeta({ base: version, dirty: true });
      if (!meta.dirty) { setState('synced', { at: new Date() }); return false; }
      busy = false; await push(); return false;
    }
    // A device that never synced takes the server copy (keeping its own as a backup); otherwise unsaved local changes
    // against a newer server copy are a conflict for the user to resolve.
    if (meta.dirty && meta.base !== 0) { setState('conflict', { server: version }); return false; }
    if (meta.dirty) localStorage.setItem(`${KEY}:replaced`, localStorage.getItem(KEY));
    localStorage.setItem(KEY, JSON.stringify(normalize(data)));
    setMeta({ base: version, dirty: false });
    return true;
  } catch { setState('offline'); return false; } finally { busy = false; }
}

// Conflict resolution, chosen by the user: keep this device's copy (overwrite the server) or take the server's.
export async function resolve(keepLocal) {
  if (keepLocal) { setMeta({ base: sync.server, dirty: true }); await push(); return false; }
  setMeta({ base: 0, dirty: false });
  return pull();
}
export const syncNow = async () => { if (meta.dirty) await push(); return pull(); };

// Another tab saved, or Back restored a stale page from the bfcache: reload so we never overwrite newer data.
addEventListener('storage', e => { if (e.key === KEY) location.reload(); });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
addEventListener('online', () => { if (meta.dirty) push(); });
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && meta.dirty) { clearTimeout(timer); push(); } });
