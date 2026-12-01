// Home (/app/): semester cards, CGPA with earlier semesters and the grade scale, backup export/import.
import { load, save, today as clock } from './store.js';
import { progress, attendanceStats, sgpa, cgpa, normalize, newSemester, uid, unmarked } from './core.js';
import { el, $, initShell, fmtDate, plural, pct, gpa, iconButton, confirmButton, saveUndoable } from './ui.js';

let data = load();
let pending = null; // { data, name } parsed import waiting for confirmation
let importError = '';

let scaleOpen = false; // keeps the grade scale <details> open across re-renders
const num = (v, min, max) => { const n = Number(v); return v !== '' && Number.isFinite(n) && n >= min && n <= max ? n : null; };
const cell = (input, ok) => { ok ? input.removeAttribute('aria-invalid') : input.setAttribute('aria-invalid', 'true'); return ok; };

function card(sem, today) {
  const p = progress(sem, today);
  const bar = el('div', { className: `track-bar${p ? '' : ' unset'}` }, el('span'));
  bar.firstChild.style.width = p ? `${p.pct}%` : '0';
  const att = attendanceStats(sem).pct, sg = sgpa(sem, data.scale);
  const stats = [att != null && `Attendance ${pct(att)}`, sg.sgpa != null && `SGPA ${gpa(sg.sgpa)}${sg.estimated ? ' est.' : ''}`].filter(Boolean);
  const missed = unmarked(sem, today).filter(x => x.date < today).length; // soft warning only, nothing is blocked
  return el('li', {}, el('a', { className: 'card', href: `semester.html?id=${encodeURIComponent(sem.id)}` },
    el('header', {}, el('h2', { textContent: sem.name }),
      el('span', { className: `pill${p?.label === 'Ongoing' ? ' on' : ''}`, textContent: p?.label ?? 'Dates not set' })),
    el('span', { className: `dates num${p ? '' : ' muted'}`, textContent: p ? `${fmtDate(sem.start)} – ${fmtDate(sem.end)}` : '—' }),
    el('span', { className: 'meta', textContent: p ? (p.label === 'Ongoing' ? p.note : `${plural(p.weeks, 'week')} · ${p.note}`) : 'Set start and end dates in semester settings' }),
    el('span', { className: 'meta num', textContent: stats.join(' · ') || 'No attendance or grades yet' }),
    missed > 0 && el('span', { className: 'pill warn', textContent: `${missed} classes not marked` }),
    el('div', { className: 'track' }, bar)));
}

function cgpaPanel() {
  const c = cgpa(data);
  const today = clock();
  const plan = data.semesters.find(s => progress(s, today)?.label === 'Ongoing') ?? data.semesters[0];
  const rows = [
    ...data.past.map(x => ({ name: x.name, credits: x.credits, v: x.sgpa, note: 'entered' })),
    ...data.semesters.map(s => { const g = sgpa(s, data.scale); return { name: s.name, credits: g.credits, v: g.sgpa, note: g.sgpa == null ? '' : g.estimated ? 'est.' : 'final' }; }),
  ];
  return el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Cumulative GPA' })),
    el('div', { className: 'hm-figure num', textContent: gpa(c.cgpa) }),
    el('p', { className: 'hm-note muted num', textContent: c.cgpa == null ? 'No grades yet. Add credits and test marks or final grades to a semester.'
      : `${plural(c.credits, 'credit')} counted${c.estimated ? ' · estimated, some grades come from test marks' : ''}` }),
    data.target != null && plan && el('p', { className: 'hm-note muted num' },
      `Target CGPA ${gpa(data.target)} · `,
      el('a', { href: `semester.html?id=${encodeURIComponent(plan.id)}#grades`, textContent: 'Plan in Grades' })),
    el('div', { className: 'table-wrap' }, el('table', { className: 'list' },
      el('thead', {}, el('tr', {}, el('th', { textContent: 'Semester' }), el('th', { className: 'num', textContent: 'Credits' }), el('th', { className: 'num', textContent: 'SGPA' }), el('th', {}))),
      el('tbody', {}, ...rows.map(r => el('tr', {}, el('td', { textContent: r.name }), el('td', { className: 'num', textContent: r.credits || '—' }),
        el('td', { className: 'num', textContent: gpa(r.v) }), el('td', { className: 'muted', textContent: r.note })))))));
}

// Editors persist on change and refresh only the computed parts, so focus stays where the user is typing.
let refresh = () => {};
const commit = () => { save(data); refresh(); };

function pastPanel() {
  const row = x => {
    const name = el('input', { type: 'text', value: x.name, 'aria-label': 'Name', on: { change: () => { if (cell(name, !!name.value.trim())) { x.name = name.value.trim(); commit(); } } } });
    const sg = el('input', { type: 'number', className: 'num', min: 0, max: 10, step: 'any', value: x.sgpa, 'aria-label': `SGPA for ${x.name}`,
      on: { change: () => { const v = num(sg.value, 0, 10); if (cell(sg, v != null)) { x.sgpa = v; commit(); } } } });
    const cr = el('input', { type: 'number', className: 'num', min: 0, max: 200, step: 'any', value: x.credits, 'aria-label': `Credits for ${x.name}`,
      on: { change: () => { const v = num(cr.value, 0, 200); if (cell(cr, v != null)) { x.credits = v; commit(); } } } });
    return el('div', { className: 'hm-row' }, name, cr, sg, iconButton('trash', `Delete ${x.name}`, () => { data.past = data.past.filter(p => p !== x); saveUndoable(data, `Deleted ${x.name}`); render(); }));
  };
  const n = el('input', { type: 'text', placeholder: 'Semester 3', 'aria-label': 'Name', required: true });
  const s = el('input', { type: 'number', className: 'num', min: 0, max: 10, step: 'any', placeholder: 'SGPA', 'aria-label': 'SGPA', required: true });
  const c = el('input', { type: 'number', className: 'num', min: 0, max: 200, step: 'any', placeholder: 'Credits', 'aria-label': 'Credits', required: true });
  const add = el('form', { className: 'hm-row hm-add', on: { submit: e => {
    e.preventDefault();
    data.past.push({ id: uid(), name: n.value.trim() || 'Semester', sgpa: num(s.value, 0, 10) ?? 0, credits: num(c.value, 0, 200) ?? 0 });
    save(data); render();
  } } }, n, c, s, iconButton('plus', 'Add earlier semester', null, 'icon-btn small'));
  add.lastChild.type = 'submit';
  return el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Earlier semesters' }), el('span', { className: 'muted', textContent: 'Before semTrack' })),
    el('div', { className: 'hm-row hm-th muted' }, el('span', { textContent: 'Name' }), el('span', { className: 'num', textContent: 'Credits' }), el('span', { className: 'num', textContent: 'SGPA' }), el('span')),
    ...data.past.map(row), add);
}

function scalePanel() {
  const sort = () => data.scale.sort((a, b) => b.min - a.min);
  const row = g => {
    const zero = g === data.scale.at(-1) && g.min === 0; // the 0 row stays so every % maps to a grade
    const name = el('input', { type: 'text', value: g.grade, 'aria-label': 'Grade', on: { change: () => { if (cell(name, !!name.value.trim())) { g.grade = name.value.trim(); commit(); } } } });
    const min = el('input', { type: 'number', className: 'num', min: 0.01, max: 100, step: 'any', value: g.min, disabled: zero, 'aria-label': `Minimum % for ${g.grade}`,
      on: { change: () => { const v = num(min.value, 0.01, 100); if (cell(min, v != null)) { g.min = v; sort(); commit(); } } } });
    const gp = el('input', { type: 'number', className: 'num', min: 0, max: 10, step: 'any', value: g.gp, 'aria-label': `Grade point for ${g.grade}`,
      on: { change: () => { const v = num(gp.value, 0, 10); if (cell(gp, v != null)) { g.gp = v; commit(); } } } });
    return el('div', { className: 'hm-row' }, name, min, gp,
      zero ? el('span') : iconButton('trash', `Delete grade ${g.grade}`, () => { data.scale = data.scale.filter(x => x !== g); saveUndoable(data, `Deleted grade ${g.grade}`); render(); }));
  };
  const n = el('input', { type: 'text', placeholder: 'Grade', 'aria-label': 'Grade', required: true });
  const m = el('input', { type: 'number', className: 'num', min: 0.01, max: 100, step: 'any', placeholder: 'Min %', 'aria-label': 'Minimum %', required: true });
  const p = el('input', { type: 'number', className: 'num', min: 0, max: 10, step: 'any', placeholder: 'Points', 'aria-label': 'Grade point', required: true });
  const add = el('form', { className: 'hm-row hm-add', on: { submit: e => {
    e.preventDefault();
    data.scale.push({ grade: n.value.trim(), min: Number(m.value), gp: Number(p.value) }); sort();
    save(data); render();
  } } }, n, m, p, iconButton('plus', 'Add grade', null, 'icon-btn small'));
  add.lastChild.type = 'submit';
  return el('details', { className: 'panel hm-scale', open: scaleOpen, on: { toggle: e => { scaleOpen = e.target.open; } } },
    el('summary', {}, el('h2', { textContent: 'Grade scale' }), el('span', { className: 'muted', textContent: 'Used to estimate grades from test marks' })),
    el('div', { className: 'hm-row hm-th muted' }, el('span', { textContent: 'Grade' }), el('span', { className: 'num', textContent: 'Min %' }), el('span', { className: 'num', textContent: 'Points' }), el('span')),
    ...data.scale.map(row), add);
}

function backupPanel(today) {
  const exp = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = el('a', { href: url, download: `semtrack-backup-${today}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const file = el('input', { type: 'file', accept: 'application/json,.json', className: 'sr-only', on: { change: async () => {
    const f = file.files[0];
    if (!f) return;
    pending = null; importError = '';
    try {
      const raw = JSON.parse(await f.text());
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.semesters)) throw new Error();
      pending = { data: normalize(raw), name: f.name }; // normalize() alone would turn a bad file into an empty seed
    } catch { importError = `${f.name} is not a semTrack backup. Your data is unchanged.`; }
    render();
  } } });
  const count = (k, d) => d.semesters.reduce((n, s) => n + s[k].length, 0);
  const sum = d => `${plural(d.semesters.length, 'semester')}, ${plural(count('subjects', d), 'subject')}, ${plural(count('attendance', d), 'attendance record')}, ${plural(count('assignments', d), 'assignment')}, ${plural(count('tests', d), 'test')}, ${plural(d.past.length, 'earlier semester')}`;
  return el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Backup' }), el('span', { className: 'muted', textContent: 'Data lives in this browser only' })),
    el('p', { className: 'hm-note muted num', textContent: `This browser: ${sum(data)}.` }),
    el('div', { className: 'actions' },
      el('button', { type: 'button', className: 'btn secondary', textContent: 'Export JSON', on: { click: exp } }),
      el('label', { className: 'btn secondary hm-file' }, 'Import JSON', file)),
    importError && el('p', { className: 'hm-error', role: 'alert', textContent: importError }),
    pending && el('div', { className: 'hm-preview' },
      el('p', { className: 'num', textContent: `${pending.name}: ${sum(pending.data)}.` }),
      el('p', { className: 'muted', textContent: 'Replacing overwrites everything in this browser. Export first if unsure.' }),
      el('div', { className: 'actions' },
        confirmButton('Replace my data', () => { data = pending.data; pending = null; saveUndoable(data, 'Replaced all data'); render(); }, 'btn'),
        el('button', { type: 'button', className: 'link-btn', textContent: 'Cancel', on: { click: () => { pending = null; render(); } } }))));
}

function render() {
  data = load(); // every edit saves before rendering; reloading also picks up sandbox seed/reset
  const today = clock();
  const sems = data.semesters.map(s => ({ s, p: progress(s, today) }));
  const lead = sems.find(x => x.p?.label === 'Ongoing') ?? sems.find(x => x.p?.label === 'Upcoming');
  const sub = el('p', { className: 'sub num' });
  const grid = el('ul', { className: 'grid' });
  let cg = el('div');
  refresh = () => {
    sub.textContent = lead ? `${lead.s.name} · ${lead.p.note}` : 'Open a semester to set its dates.';
    grid.replaceChildren(...data.semesters.map(s => card(s, today)));
    cg.replaceWith(cg = cgpaPanel());
  };
  const addSem = () => {
    const n = Math.max(0, ...data.semesters.map(s => parseInt(s.name.match(/\d+/)?.[0], 10) || 0)) + 1;
    data.semesters.push(newSemester(n, data.semesters.some(s => s.id === String(n)) ? { id: uid() } : {}));
    save(data); render();
  };
  $('#home').replaceChildren(
    el('div', { className: 'title-row' }, el('div', {}, el('h1', { textContent: 'Semesters' }), sub),
      el('button', { type: 'button', className: 'btn secondary', textContent: 'Add semester', on: { click: addSem } })),
    grid,
    // CGPA beside the three editors keeps both columns about the same height
    el('div', { className: 'hm-section cols even' }, cg, el('div', { className: 'stack' }, pastPanel(), scalePanel(), backupPanel(today))));
  refresh();
}

initShell(render);
addEventListener('themechange', render);
render();
