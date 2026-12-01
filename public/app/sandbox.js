// Sandbox toolbar (only loaded when env.js says SANDBOX): move the app clock, seed a demo semester, wipe demo data.
// URL params for scripted screenshots, applied once then stripped: ?today=YYYY-MM-DD &seed=N &theme=dark
import { el, confirmButton, THEMES } from './ui.js';
import { load, save, today, setToday } from './store.js';
import { addDays, isDate, weekday, todayISO, newSemester, seed as blank } from './core.js';
import { simulate } from './sim.js';

const DEMO = { start: '2027-01-04', end: '2027-05-15' };

// Replace Semester 4's contents with a simulated semester as of date d. Keeps its dates if it has them; otherwise
// uses the demo dates, or (if d is outside them) a semester that started 8 weeks before d.
function seedDemo(n, d) {
  const data = load();
  let sem = data.semesters.find(s => s.id === '4');
  if (!sem) data.semesters.unshift(sem = newSemester(4));
  let { start, end } = sem.start && sem.end ? sem : DEMO;
  if (!(sem.start && sem.end) && (d < start || d > end)) { start = addDays(d, 1 - weekday(d) - 56); end = addDays(start, 131); }
  Object.assign(sem, simulate({ seed: n, start, end, today: d, id: sem.id, name: sem.name }), { threshold: sem.threshold });
  save(data);
}

function applyParams() {
  const q = new URLSearchParams(location.search);
  if (!['today', 'seed', 'theme'].some(k => q.has(k))) return false;
  if (isDate(q.get('today'))) setToday(q.get('today'));
  const t = q.get('theme');
  if (THEMES.some(([v]) => v && v === t)) { document.documentElement.dataset.theme = t; try { localStorage.setItem('semtrack:theme', t); } catch {} }
  if (/^\d+$/.test(q.get('seed') ?? '')) seedDemo(Number(q.get('seed')), today());
  for (const k of ['today', 'seed', 'theme']) q.delete(k);
  history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  return true;
}

export function mount(onTodayChange) {
  if (applyParams()) { location.reload(); return; } // views hold the data loaded before the seed; start clean once

  document.head.append(el('link', { rel: 'stylesheet', href: '/app/sandbox.css' }));
  document.body.classList.add('sandboxed');
  const date = el('input', { type: 'date', className: 'sb-date', 'aria-label': 'Simulated date', required: true });
  const real = el('button', { type: 'button', className: 'btn secondary', textContent: 'Back to real date' });
  const sync = () => { date.value = today(); real.disabled = date.value === todayISO(); };
  const set = d => { setToday(d); sync(); onTodayChange(); };
  const btn = (text, fn, label) => el('button', { type: 'button', className: 'btn secondary', textContent: text, 'aria-label': label, on: { click: fn } });

  date.addEventListener('change', () => isDate(date.value) && set(date.value));
  real.addEventListener('click', () => set(null));
  document.body.append(el('div', { className: 'sandbox-bar', role: 'region', 'aria-label': 'Sandbox controls' },
    el('span', { className: 'pill warn', textContent: 'Sandbox' }), date,
    btn('−1 day', () => set(addDays(today(), -1)), 'Back one day'),
    btn('+1 day', () => set(addDays(today(), 1)), 'Forward one day'),
    btn('+1 week', () => set(addDays(today(), 7)), 'Forward one week'),
    real,
    btn('Seed demo semester', () => { seedDemo(1 + Math.floor(Math.random() * 9999), today()); location.reload(); }),
    confirmButton('Reset sandbox data', () => { save(blank()); location.reload(); }, 'btn secondary danger')));
  const bar = document.body.lastElementChild;
  new ResizeObserver(() => { document.body.style.paddingBottom = `${bar.offsetHeight}px`; }).observe(bar); // never covers content
  sync();
}
