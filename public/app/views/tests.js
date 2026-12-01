// Tests view: add, inline-edit and delete tests per subject, plus a per-subject grade summary. Numbers come from core.
import { subjectOf, testStats, subjectGrade, uid, isDate } from '../core.js';
import { el, empty, field, subjectSelect, iconButton, confirmButton, pct, fmtDate, subjectTag } from '../ui.js';

let editingId = null; // survives the re-render that starts an edit; cleared when that row is gone

const num = v => String(+v.toFixed(2));
const parseNum = s => (s.trim() ? Number(s) : NaN); // '' must not become 0
const parseOutOf = s => (s.trim() ? Number(s) : null); // empty = same as max
const pctOf = t => (t.score / t.max) * 100;
const scaledOf = t => (t.score / t.max) * t.outOf;
const dateKey = d => d || '9999-12-31'; // undated tests sort last

function check({ name, date, score, max, outOf }) {
  if (!name) return 'Name the test.';
  if (date && !isDate(date)) return 'Pick a valid date.';
  if (!Number.isFinite(max) || max <= 0) return 'Max must be more than 0.';
  if (!Number.isFinite(score) || score < 0 || score > max) return `Score must be between 0 and ${num(max)}.`;
  if (outOf != null && !(Number.isFinite(outOf) && outOf > 0)) return 'Counts as must be more than 0.';
  return null;
}
const read = o => ({ name: o.name.value.trim(), date: o.date.value, score: parseNum(o.score.value), max: parseNum(o.max.value), outOf: parseOutOf(o.outOf.value) });
const bar = v => { const fill = el('span'); fill.style.width = `${v}%`; return el('div', { className: 'track-bar tests-bar', 'aria-hidden': 'true' }, fill); };

function editRow(t, subject, { save, rerender }) {
  const f = {
    name: el('input', { type: 'text', value: t.name, maxLength: 80, 'aria-label': 'Test name' }),
    date: el('input', { type: 'date', value: t.date ?? '', 'aria-label': 'Date' }),
    score: el('input', { type: 'number', min: 0, step: 'any', value: String(t.score), 'aria-label': 'Score' }),
    max: el('input', { type: 'number', min: 0, step: 'any', value: String(t.max), 'aria-label': 'Max' }),
    outOf: el('input', { type: 'number', min: 0.5, step: 0.5, value: t.outOf == null ? '' : String(t.outOf), placeholder: 'Same as max', 'aria-label': 'Counts as' }),
  };
  const msg = el('p', { className: 'tests-msg', 'aria-live': 'polite' });
  const commit = () => {
    const v = read(f), err = check(v);
    msg.textContent = err ?? '';
    if (err) return;
    Object.assign(t, { name: v.name, date: v.date || null, score: v.score, max: v.max, outOf: v.outOf });
    editingId = null;
    save();
  };
  const cancel = () => { editingId = null; rerender(); };
  const onKey = e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') cancel(); };
  for (const i of Object.values(f)) i.addEventListener('keydown', onKey);
  return el('tr', { className: 'tests-edit' },
    el('td', {}, f.name),
    el('td', { textContent: subject }),
    el('td', {}, f.date),
    el('td', { className: 'num' }, el('div', { className: 'tests-pair' }, f.score, el('span', { className: 'muted', textContent: '/' }), f.max)),
    el('td', { className: 'num' }, f.outOf),
    el('td', {},
      el('div', { className: 'tests-acts' },
        el('button', { type: 'button', className: 'btn small', textContent: 'Save', on: { click: commit } }),
        el('button', { type: 'button', className: 'btn small secondary', textContent: 'Cancel', on: { click: cancel } })),
      msg));
}

export function render(root, ctx) {
  const { sem, today, data, save, rerender, go } = ctx;
  if (!sem.subjects.length) {
    root.append(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' })));
    return;
  }
  const filter = subjectOf(sem, ctx.sub) ? ctx.sub : '';
  const subjectName = id => subjectOf(sem, id)?.name ?? '—';
  const list = sem.tests
    .filter(t => !filter || t.subjectId === filter)
    .sort((a, b) => subjectName(a.subjectId).localeCompare(subjectName(b.subjectId)) || dateKey(a.date).localeCompare(dateKey(b.date)) || a.name.localeCompare(b.name));
  if (editingId && !list.some(t => t.id === editingId)) editingId = null;

  const picker = el('select', {
    className: 'tests-filter', 'aria-label': 'Filter by subject',
    on: { change: () => go(picker.value ? `#tests/${picker.value}` : '#tests') },
  }, el('option', { value: '', textContent: 'All subjects', selected: !filter }),
    ...sem.subjects.map(s => el('option', { value: s.id, textContent: s.name, selected: s.id === filter })));

  const f = {
    subject: subjectSelect(sem, filter),
    name: el('input', { type: 'text', maxLength: 80, placeholder: 'e.g. Unit test 2', required: true }),
    date: el('input', { type: 'date', value: today }),
    score: el('input', { type: 'number', min: 0, step: 'any', required: true }),
    max: el('input', { type: 'number', min: 0, step: 'any', required: true }),
    outOf: el('input', { type: 'number', min: 0.5, step: 0.5, placeholder: 'Same as max' }),
  };
  const addMsg = el('p', { className: 'tests-msg', 'aria-live': 'polite' });
  const addForm = el('form', {
    className: 'inline-form tests-form', noValidate: true,
    on: {
      submit: e => {
        e.preventDefault();
        const v = read(f), err = check(v);
        addMsg.textContent = err ?? '';
        if (err) return;
        sem.tests.push({ id: uid(), subjectId: f.subject.value, name: v.name, date: v.date || null, score: v.score, max: v.max, outOf: v.outOf });
        save();
      },
    },
  }, field('Subject', f.subject), field('Name', f.name), field('Date (optional)', f.date), field('Score', f.score), field('Max', f.max),
    field('Counts as (optional)', f.outOf, 'e.g. a 20-mark test reduced to 10'),
    el('button', { type: 'submit', className: 'btn', textContent: 'Add test' }));

  const rowOf = t => (t.id === editingId ? editRow(t, subjectName(t.subjectId), ctx) : el('tr', {},
    el('td', { textContent: t.name }),
    el('td', {}, subjectOf(sem, t.subjectId) ? subjectTag(sem, t.subjectId, subjectName(t.subjectId)) : '—'),
    el('td', { textContent: fmtDate(t.date) }),
    el('td', { className: 'num', textContent: `${num(t.score)} / ${num(t.max)}${t.outOf == null ? '' : ` → ${num(scaledOf(t))} / ${num(t.outOf)}`}` }),
    el('td', { className: 'num', textContent: pct(pctOf(t)) }),
    el('td', {},
      el('div', { className: 'tests-acts' },
        iconButton('edit', `Edit ${t.name}`, () => { editingId = t.id; rerender(); }),
        confirmButton('Delete', () => { sem.tests = sem.tests.filter(x => x !== t); save({ undo: `Deleted ${t.name}` }); })))));

  const listBody = list.length
    ? el('div', { className: 'table-wrap' }, el('table', { className: 'list tests-list' },
      el('thead', {}, el('tr', {},
        el('th', { textContent: 'Test' }), el('th', { textContent: 'Subject' }), el('th', { textContent: 'Date' }),
        el('th', { className: 'num', textContent: 'Score' }), el('th', { className: 'num', textContent: '%' }),
        el('th', { className: 'sr-only', textContent: 'Actions' }))),
      el('tbody', {}, ...list.map(rowOf))))
    : empty(filter ? 'No tests for this subject yet.' : 'No tests yet. Add the first one above.');

  const testsPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Tests' }), picker),
    addForm, addMsg, listBody);

  const sums = sem.subjects.map(s => ({ s, st: testStats(sem, s.id), g: subjectGrade(sem, s, data.scale) }));
  const summary = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Subject summary' })),
    el('div', { className: 'table-wrap' }, el('table', { className: 'list tests-sum' },
      el('thead', {}, el('tr', {},
        el('th', { textContent: 'Subject' }), el('th', { className: 'num', textContent: 'Tests' }),
        el('th', { className: 'num', textContent: 'Score' }), el('th', { className: 'num', textContent: '%' }),
        el('th', { textContent: 'Grade' }))),
      el('tbody', {}, ...sums.map(({ s, st, g }) => el('tr', {},
        el('td', {}, subjectTag(sem, s.id, el('a', { href: `#tests/${s.id}`, textContent: s.name }))),
        el('td', { className: 'num', 'data-label': 'Tests', textContent: String(st.count) }),
        el('td', { className: 'num', 'data-label': 'Score', textContent: st.count ? `${num(st.score)} / ${num(st.max)}` : '—' }),
        el('td', { className: 'num' }, pct(st.pct), st.pct == null ? null : bar(st.pct)),
        el('td', {}, g
          ? el('div', { className: 'tests-grade' }, el('span', { textContent: g.grade }),
            el('span', { className: g.estimated ? 'pill' : 'pill on', textContent: g.estimated ? 'Estimated' : 'Final' }))
          : '—')))))));

  root.append(el('div', { className: 'stack tests-stack' }, testsPanel, summary));
  root.querySelector('.tests-edit input')?.focus();
}
