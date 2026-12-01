// Settings (gear): #settings (general) | #settings/subjects | #settings/timetable.
import { uid, isTime, KINDS, removeSubject, progress, versionAt, slotsOf, splitTimetable, removeVersion } from '../core.js';
import { el, field, empty, plural, iconButton, confirmButton, subjectSelect, fmtDate } from '../ui.js';
import { CATALOG, semNumber, subjectFrom } from '../syllabus.js';

const SUBS = [['general', 'General', '#settings'], ['subjects', 'Subjects', '#settings/subjects'], ['timetable', 'Timetable', '#settings/timetable']];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
let justSaved = false; // survives the re-render that ctx.save() triggers, so the "Saved" stamp shows once

export function render(root, ctx) {
  const sub = SUBS.some(([k]) => k === ctx.sub) ? ctx.sub : 'general';
  root.append(
    el('nav', { className: 'subtabs', 'aria-label': 'Settings' }, ...SUBS.map(([k, name, href]) =>
      el('a', { href, textContent: name, 'aria-current': k === sub ? 'page' : null }))),
    sub === 'subjects' ? subjects(ctx) : sub === 'timetable' ? timetable(ctx) : general(ctx));
}

// ---------- general ----------
function general(ctx) {
  const { sem } = ctx;
  const name = el('input', { name: 'name', value: sem.name, required: true, maxLength: 60, autocomplete: 'off' });
  const start = el('input', { type: 'date', value: sem.start });
  const end = el('input', { type: 'date', value: sem.end, min: sem.start || null });
  const threshold = el('input', { type: 'number', className: 'num', value: sem.threshold, min: 1, max: 99, step: 1, required: true });
  const stamp = el('span', { className: 'stamp', role: 'status' });
  if (justSaved) requestAnimationFrame(() => { stamp.textContent = 'Saved'; }); // set after insertion so it is announced
  justSaved = false;
  start.addEventListener('input', () => { end.min = start.value; });
  const form = el('form', { className: 'panel', on: {
    input: () => { stamp.textContent = ''; },
    submit: e => {
      e.preventDefault(); // native validation (required, min) has already passed
      Object.assign(sem, { name: name.value.trim() || sem.name, start: start.value, end: end.value,
        threshold: Math.min(99, Math.max(1, Math.round(Number(threshold.value)) || 75)) });
      justSaved = true;
      ctx.save();
    },
  } },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Semester' })),
    el('div', { className: 'pair' }, field('Name', name), field('Attendance threshold %', threshold, 'Minimum to stay eligible, usually 75')),
    el('div', { className: 'pair' }, field('Start date', start), field('End date', end)),
    el('div', { className: 'actions' }, el('button', { className: 'btn', textContent: 'Save' }), stamp));
  const result = el('input', { type: 'checkbox', checked: !!sem.result, on: { change: e => { sem.result = e.target.checked; ctx.save(); } } });
  form.insertBefore(field('Result declared', result, 'Only official grades count towards SGPA; estimates from tests are ignored.'), form.lastChild);
  return el('div', { className: 'cols settings-cols' }, form, overview(sem, ctx.today));
}

// What the semester holds so far, with links to the other two settings pages.
function overview(sem, today) {
  const p = progress(sem, today);
  const credits = sem.subjects.reduce((n, s) => n + s.credits, 0), pts = sem.slots.reduce((n, s) => n + s.points, 0);
  const row = (k, v) => [el('dt', { textContent: k }), el('dd', { className: 'num', textContent: v })];
  return el('section', { className: 'panel overview-panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'This semester' })),
    el('dl', { className: 'overview' },
      row('Length', p ? plural(p.weeks, 'week') : '—'), row('Status', p ? (p.label === 'Ongoing' ? `Week ${p.week} of ${p.weeks}` : p.label) : '—'),
      row('Subjects', sem.subjects.length), row('Credits', credits),
      row('Classes a week', sem.slots.length), row('Points a week', pts), row('Threshold', `${sem.threshold}%`)),
    el('div', { className: 'actions' },
      el('a', { href: '#settings/subjects', textContent: 'Edit subjects' }), el('a', { href: '#settings/timetable', textContent: 'Edit timetable' })));
}

// ---------- subjects ----------
const KEEP = [['slots', 'class', 'classes'], ['attendance', 'attendance mark'], ['assignments', 'assignment'], ['tests', 'test']];
// What deleting a subject also removes, e.g. "Also removes 4 classes, 12 attendance marks". Empty if nothing.
export function consequence(sem, id) {
  const parts = KEEP.map(([k, w, ws]) => [sem[k].filter(x => x.subjectId === id).length, w, ws]).filter(([n]) => n).map(([n, w, ws]) => plural(n, w, ws));
  return parts.length ? `Also removes ${parts.join(', ')}` : '';
}

function subjects(ctx) {
  const { sem, data } = ctx;
  // text/number fields: write on change and persist without re-render, so focus stays put
  const edit = (input, apply) => input.addEventListener('change', () => { apply(input); ctx.persist(); });
  const rows = sem.subjects.map((s, n) => {
    const name = el('input', { value: s.name, required: true, 'aria-label': `Subject ${n + 1} name` });
    edit(name, i => { const v = i.value.trim(); if (v) s.name = v; i.value = s.name; });
    const code = el('input', { value: s.code, 'aria-label': `${s.name} code`, autocomplete: 'off' });
    edit(code, i => { s.code = i.value.trim(); i.value = s.code; });
    const credits = el('input', { type: 'number', className: 'num', value: s.credits, min: 0, max: 40, step: 0.5, 'aria-label': `${s.name} credits` });
    edit(credits, i => { const n = Number(i.value); s.credits = Number.isFinite(n) && i.value !== '' ? Math.min(40, Math.max(0, n)) : s.credits; i.value = s.credits; });
    const ca = el('input', { type: 'number', className: 'num', value: s.ca, min: 0, max: 100, step: 1, 'aria-label': `${s.name} CA %` });
    edit(ca, i => { const n = Number(i.value); s.ca = Number.isFinite(n) && i.value !== '' ? Math.min(100, Math.max(0, Math.round(n))) : s.ca; i.value = s.ca; });
    const known = data.scale.some(g => g.gp === s.grade);
    const grade = el('select', { 'aria-label': `${s.name} final grade` },
      el('option', { value: '', textContent: '— (from tests)', selected: s.grade == null }),
      ...data.scale.map(g => el('option', { value: g.gp, textContent: `${g.grade} (${g.gp})`, selected: g.gp === s.grade })),
      s.grade != null && !known && el('option', { value: s.grade, textContent: String(s.grade), selected: true }));
    edit(grade, i => { s.grade = i.value === '' ? null : Number(i.value); });
    // the warning shows while Delete is armed ("Delete?"), so it costs no space the rest of the time
    const note = el('div', { className: 'consequence', id: `del-${s.id}`, hidden: true, textContent: consequence(sem, s.id) || 'Nothing else to remove' });
    const del = confirmButton('Delete', () => { removeSubject(sem, s.id); ctx.save({ undo: `Deleted ${s.name}` }); });
    del.setAttribute('aria-describedby', note.id);
    let t;
    del.addEventListener('click', () => { clearTimeout(t); note.hidden = false; t = setTimeout(() => { note.hidden = true; }, 3000); });
    return el('tr', {},
      el('td', { 'data-label': 'Name' }, name),
      el('td', { 'data-label': 'Code' }, code),
      el('td', { 'data-label': 'Credits', className: 'num' }, credits),
      el('td', { 'data-label': 'CA %', className: 'num' }, ca),
      el('td', { 'data-label': 'Final grade' }, grade),
      el('td', { className: 'del' }, del, note));
  });

  const name = el('input', { required: true, placeholder: 'Data structures', autocomplete: 'off' });
  const code = el('input', { placeholder: 'CS204', autocomplete: 'off' });
  const credits = el('input', { type: 'number', className: 'num', min: 0, max: 40, step: 0.5, value: 3 });
  const ca = el('input', { type: 'number', className: 'num', min: 0, max: 100, step: 1, value: 40 });
  const add = el('form', { className: 'inline-form', on: { submit: e => {
    e.preventDefault();
    const c = Number(credits.value);
    sem.subjects.push({ id: uid(), name: name.value.trim() || 'Subject', code: code.value.trim(), credits: Number.isFinite(c) ? Math.min(40, Math.max(0, c)) : 0, grade: null, ca: Math.min(100, Math.max(0, Math.round(Number(ca.value)) || 0)) });
    ctx.save();
  } } }, field('Name', name), field('Code', code), field('Credits', credits), field('CA %', ca), el('button', { className: 'btn', textContent: 'Add subject' }));

  const cat = (CATALOG[semNumber(sem)] ?? []).filter(c => !sem.subjects.some(s => s.code === c[0]));
  let fromCat = null;
  if (cat.length) {
    const pick = el('select', { 'aria-label': 'Course' }, ...cat.map(c => el('option', { value: c[0], textContent: `${c[0]} ${c[1]}` })));
    const opt = el('select', { 'aria-label': 'Elective' });
    const sync = () => { const o = cat.find(c => c[0] === pick.value)[4]; opt.replaceChildren(...(o ?? []).map(t => el('option', { value: t, textContent: t }))); opt.hidden = !o; };
    pick.addEventListener('change', sync); sync();
    fromCat = el('form', { className: 'inline-form', on: { submit: e => {
      e.preventDefault();
      const c = cat.find(c => c[0] === pick.value), sub = subjectFrom(c);
      if (c[4]) sub.name = opt.value;
      sem.subjects.push(sub);
      ctx.save();
    } } }, field('Course', pick), el('div', { className: 'field' }, opt), el('button', { className: 'btn', textContent: 'Add from syllabus' }));
  }

  return el('div', { className: 'stack' },
    el('section', { className: 'panel' },
      el('div', { className: 'panel-head' }, el('h2', { textContent: 'Subjects' }),
        el('span', { className: 'muted num', textContent: plural(sem.subjects.length, 'subject') })),
      rows.length
        ? el('div', { className: 'table-wrap' }, el('table', { className: 'list subjects-table' },
          el('thead', {}, el('tr', {}, ...['Name', 'Code', 'Credits', 'CA %', 'Final grade', ''].map((h, i) =>
            el('th', { textContent: h, className: i === 2 || i === 3 ? 'num' : null, scope: 'col' })))),
          el('tbody', {}, rows)))
        : empty('No subjects yet. Add the first one below.')),
    fromCat && el('section', { className: 'panel' }, el('div', { className: 'panel-head' }, el('h2', { textContent: 'Add from syllabus' })), fromCat),
    el('section', { className: 'panel' }, el('div', { className: 'panel-head' }, el('h2', { textContent: 'Add a subject' })),
      el('p', { className: 'muted', textContent: 'CA % is the share of marks from continuous assessment; the rest is the end-sem exam.' }), add));
}

// ---------- timetable ----------
// One hour after HH:MM, capped at 23:59.
export const plusHour = t => { const h = Number(t.slice(0, 2)) + 1; return h > 23 ? '23:59' : `${String(h).padStart(2, '0')}${t.slice(2)}`; };

function slotRow(ctx, slot, label) {
  const { sem } = ctx;
  const start = el('input', { type: 'time', className: 'num', value: slot.start, required: true, 'aria-label': `${label} start` });
  const end = el('input', { type: 'time', className: 'num', value: slot.end, required: true, 'aria-label': `${label} end` });
  const err = el('div', { className: 'slot-error', role: 'alert' });
  const times = () => {
    const ok = isTime(start.value) && isTime(end.value) && end.value > start.value;
    end.toggleAttribute('aria-invalid', !ok) && end.setAttribute('aria-invalid', 'true');
    err.textContent = ok ? '' : 'End must be after start';
    if (ok) { slot.start = start.value; slot.end = end.value; ctx.persist(); }
  };
  start.addEventListener('change', times); end.addEventListener('change', times);
  const subject = subjectSelect(sem, slot.subjectId, { 'aria-label': `${label} subject`, className: 'slot-subject' });
  subject.addEventListener('change', () => { slot.subjectId = subject.value; ctx.persist(); });
  const kind = el('select', { 'aria-label': `${label} kind` }, ...KINDS.map(k => el('option', { value: k, textContent: k, selected: k === slot.kind })));
  kind.addEventListener('change', () => { slot.kind = kind.value; ctx.persist(); });
  const points = el('input', { type: 'number', className: 'num', value: slot.points, min: 1, max: 10, step: 1, 'aria-label': `${label} points` });
  points.addEventListener('change', () => { const n = Math.round(Number(points.value)); slot.points = n >= 1 ? Math.min(10, n) : slot.points; points.value = slot.points; ctx.persist(); });
  return el('li', { className: 'slot' },
    el('div', { className: 'slot-times' }, start, el('span', { className: 'muted', textContent: '–', 'aria-hidden': 'true' }), end),
    subject, kind, el('label', { className: 'slot-points' }, points, el('span', { className: 'muted', textContent: 'pts' })),
    iconButton('trash', `Delete ${label}`, () => { sem.slots = sem.slots.filter(x => x !== slot); ctx.save(); }),
    err);
}

let chosen = { sem: null, from: undefined }; // the timetable being edited; undefined = the one in force today
function timetable(ctx) {
  const { sem } = ctx;
  if (!sem.subjects.length) return empty('Add subjects first, then build the weekly timetable. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects' }));
  const vs = sem.versions ?? [];
  if (chosen.sem !== sem.id || (chosen.from !== undefined && chosen.from !== null && !vs.includes(chosen.from))) chosen = { sem: sem.id, from: undefined };
  const from = chosen.from === undefined ? versionAt(sem, ctx.today) : chosen.from;
  const mine = slotsOf(sem, from);
  const sel = el('select', { 'aria-label': 'Timetable' }, el('option', { value: '', textContent: 'From start of semester', selected: from === null }),
    ...vs.map(v => el('option', { value: v, textContent: `From ${fmtDate(v)}`, selected: v === from })));
  const err = el('div', { className: 'slot-error', role: 'alert' });
  const date = el('input', { type: 'date', min: sem.start || null, max: sem.end || null, required: true, 'aria-label': 'Timetable changes from' });
  sel.addEventListener('change', () => { chosen = { sem: sem.id, from: sel.value || null }; ctx.rerender(); });
  const change = el('form', { className: 'inline-form', on: { submit: e => {
    e.preventDefault();
    if (!splitTimetable(sem, date.value)) { err.textContent = vs.includes(date.value) ? 'A timetable already starts that day' : 'Pick a valid date'; return; }
    chosen = { sem: sem.id, from: date.value };
    ctx.save();
  } } }, field('Timetable changes from…', date), el('button', { className: 'btn secondary', textContent: 'Start new timetable' }));
  const head = el('div', { className: 'panel tt-head' }, field('Timetable', sel), change, err,
    from && confirmButton('Remove this change', () => { removeVersion(sem, from); chosen = { sem: sem.id, from: undefined }; ctx.save({ undo: `Removed the timetable from ${fmtDate(from)}` }); }),
    el('p', { className: 'muted', textContent: 'Classes already marked keep their details.' }));
  const days = [1, 2, 3, 4, 5, 6, ...(mine.some(s => s.day === 7) ? [7] : [])];
  return el('div', { className: 'week' }, head, ...days.map(day => {
    const list = mine.filter(s => s.day === day).sort((a, b) => a.start.localeCompare(b.start));
    const pts = list.reduce((n, s) => n + s.points, 0);
    const addSlot = () => {
      let start = list.at(-1)?.end ?? '09:00';
      if (start >= '23:00') start = '09:00';
      sem.slots.push({ id: uid(), subjectId: sem.subjects[0].id, day, start, end: plusHour(start), kind: 'Lecture', points: 1, from });
      ctx.save();
    };
    return el('section', { className: 'panel day', 'aria-label': DAY_NAMES[day - 1] },
      el('div', { className: 'panel-head' }, el('h2', { textContent: DAY_NAMES[day - 1] }),
        el('span', { className: 'muted num', textContent: list.length ? `${plural(list.length, 'class', 'classes')} · ${plural(pts, 'point')}` : '0 classes' })),
      list.length ? el('ul', { className: 'slots' }, list.map((s, i) => slotRow(ctx, s, `${DAY_NAMES[day - 1]} class ${i + 1}`))) : el('p', { className: 'muted day-none', textContent: 'No classes.' }),
      el('button', { type: 'button', className: 'btn secondary small', textContent: 'Add class', on: { click: addSlot } }));
  }));
}
