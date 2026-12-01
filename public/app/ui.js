// DOM helpers shared by every view. Text always goes in as textContent, never as HTML.
import { parse, DAYS, weekday, subjectHue, shortName } from './core.js';
import { SANDBOX, sync, pull, syncNow, resolve, save, snapshot } from './store.js';

// el('div', { className: 'x', 'aria-label': 'y', on: { click } }, ...children). null/false children are skipped.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k.startsWith('aria-') || k.startsWith('data-') || k === 'role' || k === 'for') e.setAttribute(k, v === true ? '' : v);
    else e[k] = v;
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
export const $ = (sel, root = document) => root.querySelector(sel);

// ---------- formatting ----------
const fmt = (s, o) => parse(s).toLocaleDateString('en-IN', o);
export const fmtDate = s => (s ? fmt(s, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'); // 4 Jan 2027
export const fmtShort = s => (s ? fmt(s, { day: 'numeric', month: 'short' }) : '—');                  // 4 Jan
export const fmtDay = s => `${DAYS[weekday(s) - 1]} ${fmtShort(s)}`;                                     // Mon 4 Jan
export const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
export const pct = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d)}%`);
export const gpa = v => (v == null ? '—' : v.toFixed(2));
export const daysAgo = n => (n === 0 ? 'today' : n === 1 ? '1 day' : `${n} days`);

// ---------- icons (16-20px outline, currentColor) ----------
const PATHS = {
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  plus: 'M12 5v14 M5 12h14',
  trash: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v6 M14 11v6',
  check: 'M20 6 9 17l-5-5',
  x: 'M18 6 6 18 M6 6l12 12',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const d of PATHS[name].split(/ (?=M)/)) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
// An icon-only button always has an accessible name.
export const iconButton = (name, label, onClick, cls = 'icon-btn small') =>
  el('button', { type: 'button', className: cls, 'aria-label': label, title: label, on: { click: onClick } }, icon(name));

// Two-step delete: first click arms ("Delete?"), second within 3s confirms. No browser dialogs.
export function confirmButton(label, onConfirm, cls = 'link-btn danger') {
  let armed = null;
  const b = el('button', { type: 'button', className: cls, textContent: label });
  b.addEventListener('click', () => {
    if (armed) { clearTimeout(armed); armed = null; onConfirm(); return; }
    b.textContent = `${label}?`; b.setAttribute('aria-label', `Confirm ${label.toLowerCase()}`);
    armed = setTimeout(() => { armed = null; b.textContent = label; b.removeAttribute('aria-label'); }, 3000);
  });
  return b;
}

// <label> + control stacked. control gets an id if it has none.
let fid = 0;
export function field(label, control, hint) {
  control.id ||= `f${++fid}`;
  return el('div', { className: 'field' }, el('label', { for: control.id, textContent: label }), control, hint && el('span', { className: 'hint', textContent: hint }));
}
// Subject colour: sets --h (the subject's hue) on a node; CSS classes .tag / .dot / .tinted / .edge turn it into
// theme-tuned colours. subjectTag(sem, id) is the standard chip: a dot and the subject's short name.
export const hued = (node, sem, id) => { node.style.setProperty('--h', subjectHue(sem, id)); return node; };
export const subjectTag = (sem, id, text) => {
  const s = sem.subjects.find(x => x.id === id);
  return hued(el('span', { className: 'tag', title: s?.name ?? '' }, el('span', { className: 'dot', 'aria-hidden': 'true' }), text ?? (s ? shortName(s) : '—')), sem, id);
};
// retired (archived) subjects are left out, unless one is the current value
export const subjectSelect = (sem, value = '', props = {}) => el('select', { required: true, ...props },
  ...sem.subjects.filter(s => !s.archived || s.id === value).map(s => el('option', { value: s.id, textContent: s.name, selected: s.id === value })));
export const empty = (text, ...extra) => el('div', { className: 'empty' }, text, ...extra);
export const kpi = (label, value, note) => el('div', {}, el('div', { className: 'kpi-label', textContent: label }),
  el('div', { className: 'kpi-value', textContent: value }), note && el('div', { className: 'kpi-note', textContent: note }));

// ---------- page shell: theme picker (+ sandbox toolbar when enabled) ----------
// The phone's status bar matches the theme's ground.
const syncThemeColor = () => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--ground').trim());
export const THEMES =[['', 'System'], ['light', 'Light'], ['dark', 'Dark'], ['neon', 'Neon'], ['batman', 'Batman'], ['jarvis', 'Jarvis']];
export function initShell(onTodayChange) {
  const slot = document.getElementById('theme-slot');
  if (slot) {
    const cur = document.documentElement.dataset.theme ?? '';
    const sel = el('select', { className: 'theme-pick', 'aria-label': 'Theme' }, ...THEMES.map(([v, n]) => el('option', { value: v, textContent: n, selected: v === cur })));
    sel.addEventListener('change', () => {
      if (sel.value) document.documentElement.dataset.theme = sel.value; else delete document.documentElement.dataset.theme;
      try { sel.value ? localStorage.setItem('semtrack:theme', sel.value) : localStorage.removeItem('semtrack:theme'); } catch {}
      window.dispatchEvent(new Event('themechange')); // charts redraw with the new colours
    });
    slot.replaceChildren(sel);
    // "Install app" appears only when the browser offers installation (theme.js keeps the prompt event)
    const install = el('button', { type: 'button', className: 'link-btn', textContent: 'Install app', hidden: !window.installPrompt, on: { click: async () => {
      window.installPrompt?.prompt();
      await window.installPrompt?.userChoice;
      window.installPrompt = null; install.hidden = true;
    } } });
    addEventListener('installready', () => { install.hidden = false; });
    slot.before(install);
  }
  syncThemeColor();
  addEventListener('themechange', syncThemeColor);
  if (SANDBOX) import('./sandbox.js').then(m => m.mount(onTodayChange));
  else { syncButton(slot); pull().then(replaced => replaced && location.reload()); }
}

// ---------- sync status + button (header) ----------
const SYNC_TEXT = { idle: 'Sync', pending: 'Saving…', saving: 'Saving…', synced: 'Synced', offline: 'Offline · retry', conflict: 'Sync conflict', signedout: 'Signed out', local: 'Local only' };
function syncButton(slot) {
  if (!slot) return;
  const b = el('button', { type: 'button', className: 'link-btn sync-btn', 'aria-live': 'polite' });
  const show = () => {
    b.textContent = SYNC_TEXT[sync.state] ?? 'Sync';
    b.dataset.state = sync.state;
    b.title = sync.state === 'local' ? 'Server storage is not set up; data stays on this device' : sync.at ? `Last synced ${sync.at.toLocaleTimeString('en-IN')}` : 'Sync with the server';
  };
  b.addEventListener('click', async () => {
    if (sync.state === 'signedout') return location.assign('/');
    if (sync.state === 'conflict') return conflictDialog();
    if (await syncNow()) location.reload();
  });
  addEventListener('syncstate', show);
  show();
  slot.before(b);
}
function conflictDialog() {
  const d = el('dialog', { className: 'panel sync-dialog' },
    el('h2', { textContent: 'This device and the server both changed' }),
    el('p', { className: 'muted', textContent: 'Choose which copy to keep. The other one is replaced.' }),
    el('div', { className: 'actions' },
      el('button', { type: 'button', className: 'btn', textContent: 'Keep this device', on: { click: async () => { d.close(); await resolve(true); } } }),
      el('button', { type: 'button', className: 'btn secondary', textContent: 'Use server copy', on: { click: async () => { d.close(); if (await resolve(false)) location.reload(); } } }),
      el('button', { type: 'button', className: 'link-btn', textContent: 'Decide later', on: { click: () => d.close() } })));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

// ---------- toast with an action (undo) ----------
export function toast(message, action, onAction, ms = 8000) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { className: 'toast', role: 'status' }, el('span', { textContent: message }),
    action && el('button', { type: 'button', className: 'link-btn', textContent: action, on: { click: () => { t.remove(); onAction(); } } }));
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
// Save `data` and offer to undo the change: restores the copy saved before it.
export function saveUndoable(data, message) {
  const prev = snapshot();
  save(data);
  if (prev) toast(message, 'Undo', () => { save(JSON.parse(prev)); location.reload(); });
}
