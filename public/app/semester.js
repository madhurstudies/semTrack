// Semester page: header + hash router. Each view module exports render(root, ctx) and owns everything inside #view.
// ctx = { data, sem, today, sub, save({ undo }?), persist, rerender, go } — mutate data/sem in place, then call save() (persists + re-renders).
import { load, save as persist, today as clock } from './store.js';
import { progress } from './core.js';
import { $, icon, initShell, fmtDate, plural, saveUndoable } from './ui.js';

const VIEWS = {
  assignments: () => import('./views/assignments.js'),
  attendance: () => import('./views/attendance.js'),
  tests: () => import('./views/tests.js'),
  analytics: () => import('./views/analytics.js'),
  timetable: () => import('./views/timetable.js'),
  grades: () => import('./views/grades.js'),
  close: () => import('./views/close.js'), // #close/YYYY-MM-DD: end-of-day flow, opened from the dashboard
  settings: () => import('./views/settings.js'), // #settings, #settings/subjects
};

const data = load();
const sem = data.semesters.find(s => s.id === new URLSearchParams(location.search).get('id'));
if (!sem) location.replace('/app/');

function header(today) {
  const p = progress(sem, today);
  document.title = `semTrack · ${sem.name}`;
  $('#title').textContent = $('#crumb').textContent = sem.name;
  $('#finding').textContent = p ? `${fmtDate(sem.start)} – ${fmtDate(sem.end)} · ${p.label === 'Ongoing' ? p.note : `${plural(p.weeks, 'week')} · ${p.label}`}` : 'Dates not set yet. Open settings to add them.';
}

let seq = 0;
async function render() {
  if (!sem) return;
  const [name, sub = ''] = location.hash.slice(1).split('/');
  const view = VIEWS[name] ? name : 'assignments';
  for (const a of document.querySelectorAll('.tabs a')) a.toggleAttribute('aria-current', a.getAttribute('href') === `#${view === 'close' ? 'assignments' : view}`) && a.setAttribute('aria-current', 'page');
  $('#gear').toggleAttribute('aria-current', view === 'settings') && $('#gear').setAttribute('aria-current', 'page');
  const today = clock();
  header(today);
  const mine = ++seq;
  const mod = await VIEWS[view]();
  if (mine !== seq) return; // a newer navigation won
  const root = $('#view');
  root.replaceChildren();
  mod.render(root, {
    data, sem, today, sub,
    // save({ undo: 'Deleted Computer Networks' }) offers an Undo for 8 s (deletes, bulk marks)
    save: (o = {}) => { if (o.undo) saveUndoable(data, o.undo); else persist(data); render(); },
    persist: () => persist(data), // save without re-rendering (keeps focus while typing)
    rerender: render,
    go: hash => { location.hash = hash; },
  });
}

if (sem) {
  $('#gear').append(icon('gear'));
  initShell(render);
  addEventListener('hashchange', render);
  addEventListener('themechange', render);
  render();
}
