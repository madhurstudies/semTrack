// Settings (gear): #settings (general) | #settings/subjects. The timetable has its own tab, #timetable.
import { PALETTE, subjectHue, uid, removeSubject, progress, timetableAt, slotsOf, allSlots } from '../core.js';
import { el, field, empty, plural, confirmButton, subjectTag } from '../ui.js';
import { CATALOG, semNumber, subjectFrom } from '../syllabus.js';

const SUBS = [['general', 'General', '#settings'], ['subjects', 'Subjects', '#settings/subjects']];
let justSaved = false; // survives the re-render that ctx.save() triggers, so the "Saved" stamp shows once

export function render(root, ctx) {
  if (ctx.sub === 'timetable') { ctx.go('#timetable'); return; } // old #settings/timetable link
  const sub = SUBS.some(([k]) => k === ctx.sub) ? ctx.sub : 'general';
  root.append(
    el('nav', { className: 'subtabs', 'aria-label': 'Settings' },
      ...SUBS.map(([k, name, href]) => el('a', { href, textContent: name, 'aria-current': k === sub ? 'page' : null })),
      el('a', { href: '#timetable', textContent: 'Timetable' })),
    sub === 'subjects' ? subjects(ctx) : general(ctx));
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

// What the semester holds so far, with links to the other two pages.
function overview(sem, today) {
  const p = progress(sem, today);
  const credits = sem.subjects.reduce((n, s) => n + s.credits, 0);
  const week = slotsOf(timetableAt(sem, today)); // the timetable in force today
  const pts = week.reduce((n, s) => n + s.points, 0);
  const row = (k, v) => [el('dt', { textContent: k }), el('dd', { className: 'num', textContent: v })];
  return el('section', { className: 'panel overview-panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'This semester' })),
    el('dl', { className: 'overview' },
      row('Length', p ? plural(p.weeks, 'week') : '—'), row('Status', p ? (p.label === 'Ongoing' ? `Week ${p.week} of ${p.weeks}` : p.label) : '—'),
      row('Subjects', sem.subjects.length), row('Credits', credits),
      row('Classes a week', week.length), row('Points a week', pts), row('Threshold', `${sem.threshold}%`)),
    el('div', { className: 'actions' },
      el('a', { href: '#settings/subjects', textContent: 'Edit subjects' }), el('a', { href: '#timetable', textContent: 'Edit timetable' })));
}

// ---------- subjects ----------
// What deleting a subject also removes, e.g. "Also removes 4 classes". Empty if nothing.
export function consequence(sem, id) {
  const n = allSlots(sem).filter(s => s.subjectId === id).length;
  return n ? `Also removes ${plural(n, 'class', 'classes')}` : '';
}
// Attendance, assignments or tests point at the subject: deleting it would lose that history, so it is retired instead.
const hasHistory = (sem, id) => ['attendance', 'assignments', 'tests'].some(k => sem[k].some(x => x.subjectId === id));

function subjectRow(ctx, s, n) {
  const { sem, data } = ctx;
  // text/number fields: write on change and persist without re-render, so focus stays put
  const edit = (input, apply) => input.addEventListener('change', () => { apply(input); ctx.persist(); });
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

  // colour: a stored hue (null = automatic); the theme sets lightness and chroma
  const preview = el('span', {}), swatches = el('div', { className: 'swatches', role: 'group', 'aria-label': `${s.name} colour` });
  const hue = el('input', { type: 'range', min: 0, max: 359, 'aria-label': `${s.name} custom hue` });
  const paint = () => {
    preview.replaceChildren(subjectTag(sem, s.id, s.name));
    hue.value = subjectHue(sem, s.id);
    swatches.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.h === String(s.color ?? ''))));
  };
  const pick = v => { s.color = v; paint(); ctx.save(); };
  swatches.append(...PALETTE.map(([label, h]) => (b => { b.style.setProperty('--h', h); return b; })(el('button', { type: 'button', className: 'dot', 'aria-label': label, title: label, 'data-h': h, on: { click: () => pick(h) } }))),
    el('button', { type: 'button', className: 'link-btn', textContent: 'Auto', 'data-h': '', on: { click: () => pick(null) } }), hue);
  hue.addEventListener('change', () => pick(Number(hue.value)));
  paint();
  let action;
  if (s.archived) {
    action = el('button', { type: 'button', className: 'link-btn', textContent: 'Restore', on: { click: () => { s.archived = false; ctx.save(); } } });
  } else if (hasHistory(sem, s.id)) {
    action = confirmButton('Retire', () => { s.archived = true; ctx.save({ undo: `Retired ${s.name}` }); }, 'link-btn');
  } else {
    // the warning shows while Delete is armed ("Delete?"), so it costs no space the rest of the time
    const note = el('div', { className: 'consequence', id: `del-${s.id}`, hidden: true, textContent: consequence(sem, s.id) || 'Nothing else to remove' });
    const del = confirmButton('Delete', () => { removeSubject(sem, s.id); ctx.save({ undo: `Deleted ${s.name}` }); });
    del.setAttribute('aria-describedby', note.id);
    let t;
    del.addEventListener('click', () => { clearTimeout(t); note.hidden = false; t = setTimeout(() => { note.hidden = true; }, 3000); });
    action = [del, note];
  }
  return el('tr', { className: s.archived ? 'retired' : null },
    el('td', { 'data-label': 'Name' }, name, el('div', { className: 'sub-colour' }, preview, swatches)),
    el('td', { 'data-label': 'Code' }, code),
    el('td', { 'data-label': 'Credits', className: 'num' }, credits),
    el('td', { 'data-label': 'CA %', className: 'num' }, ca),
    el('td', { 'data-label': 'Final grade' }, grade),
    el('td', { className: 'del' }, action));
}

function subjects(ctx) {
  const { sem } = ctx;
  const rows = sem.subjects.map((s, n) => ({ retired: !!s.archived, tr: subjectRow(ctx, s, n) }));
  const keeps = sem.subjects.some(s => s.archived || hasHistory(sem, s.id));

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
          el('tbody', {}, [...rows.filter(r => !r.retired), ...rows.filter(r => r.retired)].map(r => r.tr))))
        : empty('No subjects yet. Add the first one below.'),
      keeps && el('p', { className: 'muted', textContent: 'Retired subjects keep their attendance, tests and assignments.' })),
    fromCat && el('section', { className: 'panel' }, el('div', { className: 'panel-head' }, el('h2', { textContent: 'Add from syllabus' })), fromCat),
    el('section', { className: 'panel' }, el('div', { className: 'panel-head' }, el('h2', { textContent: 'Add a subject' })),
      el('p', { className: 'muted', textContent: 'CA % is the share of marks from continuous assessment; the rest is the end-sem exam.' }), add));
}
