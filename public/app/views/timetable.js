// Timetable: the weekly grid. Week mode marks attendance from it; Edit mode changes cells and periods.
import { timetableAt, splitTimetable, removeTimetable, sessionsOn, setAttendance, inSemester, addDays, weekday, isDate, uid, subjectOf, DAYS, KINDS } from '../core.js';
import { el, hued, fmtDay, fmtShort, field, subjectSelect, empty, confirmButton } from '../ui.js';

const MARK = { present: ['●', 'Present'], absent: ['×', 'Absent'], cancelled: ['–', 'NA'] };
let ttFrom;            // chosen timetable's `from` ('' = first); undefined = the one in force today
let mode = 'week';
let weekOf = null;     // Monday of the shown week
let sel = null;        // week: { date, key }; edit: { day, period }
let err = '';          // shown once on the next render
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const range = p => `${p.start}–${p.end}`;
const monday = d => addDays(d, 1 - weekday(d));

export function render(root, ctx) {
  const { sem, today } = ctx;
  const tts = sem.timetables;
  const tt = tts.find(t => (t.from ?? '') === ttFrom) ?? timetableAt(sem, today) ?? tts[0];
  const e = err; err = '';
  const hasSubjects = sem.subjects.some(s => !s.archived);
  weekOf ??= monday(today);
  const redo = (msg = '') => { err = msg; ctx.save(); };

  const picker = el('select', { 'aria-label': 'Timetable', on: { change: x => { ttFrom = x.target.value; sel = null; ctx.rerender(); } } },
    ...tts.map(t => el('option', { value: t.from ?? '', selected: t === tt, textContent: t.from ? `From ${fmtShort(t.from)} ${t.from.slice(0, 4)}` : 'From start of semester' })));
  const when = el('input', { type: 'date', 'aria-label': 'Changes from', min: sem.start || null, max: sem.end || null });
  const split = el('p', { className: 'tt-err', role: 'alert', hidden: !e, textContent: e });
  const head = el('section', { className: 'panel' },
    el('div', { className: 'tt-bar' }, picker, when,
      el('button', { type: 'button', className: 'btn small secondary', textContent: 'Changes from…', on: { click: () => {
        const n = isDate(when.value) ? splitTimetable(sem, when.value) : null;
        if (!n) { split.textContent = isDate(when.value) ? 'A timetable already starts on that date.' : 'Pick a date first.'; split.hidden = false; return; }
        ttFrom = n.from; sel = null; ctx.save();
      } } }),
      tt.from && confirmButton('Remove this change', () => { removeTimetable(sem, tt.from); ttFrom = undefined; sel = null; ctx.save({ undo: 'Removed timetable change' }); })),
    split,
    el('p', { className: 'muted tt-note', textContent: 'Changing the timetable never changes attendance you have marked.' }));

  const modes = el('div', { className: 'seg', role: 'group', 'aria-label': 'Mode' },
    ...[['week', 'Week'], ['edit', 'Edit']].map(([m, n]) => el('button', { type: 'button', textContent: n, 'aria-pressed': String(mode === m),
      on: { click: () => { mode = m; sel = null; ctx.rerender(); } } })));

  const body = [];
  if (!hasSubjects) body.push(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' }), mode === 'edit' ? ' (Lunch and ELH can still be set.)' : ''));
  body.push(mode === 'week' ? weekPanel(ctx, tt, redo) : editPanel(ctx, tt, redo));
  root.append(el('div', { className: 'stack tt-view' }, head, el('div', { className: 'tt-modes' }, modes), ...body));
}

// day -> Map(periodIndex -> cell covering it)
function cover(tt, day, skipId = null) {
  const idx = new Map(tt.periods.map((p, i) => [p.id, i])), m = new Map();
  for (const c of tt.cells) if (c.day === day && c.id !== skipId && idx.has(c.period))
    for (let i = idx.get(c.period); i < idx.get(c.period) + c.span; i++) m.set(i, c);
  return m;
}
const days = tt => (tt.cells.some(c => c.day === 7) ? 7 : 6);

// Build the grid; rows = [{ label, dim, day, date? }]; cellFn(cell|null, row, periodIndex) -> element content or null for a plain box.
function grid(tt, rows, makeCell, headExtra) {
  const n = tt.periods.length;
  const g = el('div', { className: 'tt-grid' }, el('div', { className: 'tt-corner' }),
    ...tt.periods.map((p, i) => el('div', { className: 'tt-ph' }, el('span', { className: 'num', textContent: range(p) }), headExtra?.(p, i))));
  g.style.gridTemplateColumns = `5.5rem repeat(${n}, minmax(5.75rem, 1fr))`;
  rows.forEach((r, ri) => {
    g.append(el('div', { className: `tt-day${r.dim ? ' dim' : ''}`, textContent: r.label }));
    const cov = cover(tt, r.day), start = new Set(tt.cells.filter(c => c.day === r.day).map(c => c.id));
    for (let i = 0; i < n; i++) {
      const c = cov.get(i);
      if (c && tt.periods[i].id !== c.period) continue; // continuation of a spanning cell
      const node = makeCell(c ?? null, r, i);
      node.style.gridColumn = `${i + 2} / span ${c ? Math.min(c.span, n - i) : 1}`;
      node.style.gridRow = String(ri + 2);
      g.append(node);
    }
  });
  return el('div', { className: 'tt-scroll' }, g);
}

function cellBody(sem, c, over = {}) {
  if (c?.type === 'lunch') return [el('span', { className: 'tt-n', textContent: 'Lunch' })];
  if (c?.type === 'free') return [el('span', { className: 'tt-n', textContent: 'ELH' })];
  if (!c) return [];
  const s = subjectOf(sem, over.subjectId ?? c.subjectId), pts = over.points ?? c.points;
  return [el('span', { className: 'tt-n', textContent: s ? s.code || s.name : 'Subject' }),
    el('span', { className: 'tt-k', textContent: `${over.kind ?? c.kind}${pts > 1 ? ` · ${pts} pts` : ''}` })];
}
// class cells take their subject's tint; Lunch/ELH stay neutral
const tint = (sem, f) => (c, r, i) => { const n = f(c, r, i); if (c?.type === 'class' && subjectOf(sem, c.subjectId)) { n.classList.add('tinted'); hued(n, sem, c.subjectId); } return n; };
const cellCls = c => `tt-cell ${c ? `tt-${c.type}` : 'tt-empty'}`;

// ---------- week mode ----------
function weekPanel(ctx, tt, redo) {
  const { sem, today } = ctx;
  const dates = Array.from({ length: days(tt) }, (_, i) => addDays(weekOf, i));
  const sess = new Map(dates.map(d => [d, sessionsOn(sem, d)]));
  const nav = d => () => { weekOf = d; sel = null; ctx.rerender(); };
  const rows = dates.map(d => ({ label: fmtDay(d), dim: !inSemester(sem, d), day: weekday(d), date: d }));
  const g = grid(tt, rows, tint(sem, (c, r) => {
    const row = c?.type === 'class' ? sess.get(r.date).find(x => x.key === c.id) : null;
    if (!c) return el('div', { className: cellCls(null) });
    const live = c.type === 'class' && !r.dim;
    const mark = row?.status && MARK[row.status];
    const kids = [...cellBody(sem, c, row ?? {}), mark && el('span', { className: `tt-s ${row.status}`, textContent: mark[0], 'aria-label': mark[1] })];
    if (!live) return el('div', { className: `${cellCls(c)}${r.dim ? ' dim' : ''}` }, ...kids);
    return el('button', { type: 'button', className: `${cellCls(c)}${sel?.date === r.date && sel.key === c.id ? ' tt-sel' : ''}`,
      'aria-pressed': String(sel?.date === r.date && sel.key === c.id), on: { click: () => { sel = { date: r.date, key: c.id }; ctx.rerender(); } } }, ...kids);
  }));
  const ids = new Set(tt.cells.map(c => c.id));
  const extras = dates.map(d => [d, sess.get(d).filter(x => !ids.has(x.key))]).filter(([, l]) => l.length);
  const label = el('span', { className: 'tt-week', textContent: `Week of ${fmtShort(weekOf)}` });
  const bar = el('div', { className: 'tt-bar' },
    el('button', { type: 'button', className: 'btn small secondary', textContent: 'Previous', on: { click: nav(addDays(weekOf, -7)) } }), label,
    el('button', { type: 'button', className: 'btn small secondary', textContent: 'Next', on: { click: nav(addDays(weekOf, 7)) } }),
    weekOf !== monday(today) && el('button', { type: 'button', className: 'link-btn', textContent: 'This week', on: { click: nav(monday(today)) } }));
  return el('section', { className: 'panel' }, bar, g,
    extras.length > 0 && el('ul', { className: 'tt-extra muted' }, extras.map(([d, l]) => el('li', { textContent: `${fmtDay(d)}, extra: ${l.map(x => `${subjectOf(sem, x.subjectId)?.code || subjectOf(sem, x.subjectId)?.name || 'Subject'} ${x.start}`).join(', ')}` }))),
    sel && markPanel(ctx, sess.get(sel.date)?.find(x => x.key === sel.key), sel.date, redo));
}
function markPanel(ctx, r, date, redo) {
  if (!r) return null;
  const s = subjectOf(ctx.sem, r.subjectId);
  const set = status => { setAttendance(ctx.sem, { date, slotId: r.slotId, subjectId: r.subjectId, start: r.start, end: r.end, kind: r.kind, points: r.points, status: r.status === status ? null : status }); ctx.save(); };
  return el('div', { className: 'tt-pop' },
    el('p', {}, el('strong', { textContent: s?.name ?? 'Subject' }), ` · ${fmtDay(date)} · ${r.start}–${r.end} · ${r.kind}${r.points > 1 ? ` · ${r.points} pts` : ''}`),
    el('div', { className: 'seg', role: 'group', 'aria-label': 'Attendance' },
      ...[['present', 'Present'], ['absent', 'Absent'], ['cancelled', 'NA']].map(([k, n]) =>
        el('button', { type: 'button', className: `seg-${k}`, textContent: n, 'aria-pressed': String(r.status === k), on: { click: () => set(k) } }))));
}

// ---------- edit mode ----------
function editPanel(ctx, tt, redo) {
  const { sem } = ctx;
  const rows = DAYS.slice(0, days(tt)).map((n, i) => ({ label: n, day: i + 1 }));
  const g = grid(tt, rows, tint(sem, (c, r, i) => el('button', { type: 'button', className: `${cellCls(c)}${sel?.day === r.day && sel.period === i ? ' tt-sel' : ''}`,
    'aria-label': `${DAYS[r.day - 1]} ${range(tt.periods[i])}`, on: { click: () => { sel = { day: r.day, period: i }; ctx.rerender(); } } }, ...cellBody(sem, c))),
    (p, i) => el('button', { type: 'button', className: 'link-btn tt-lb', textContent: 'Lunch every day', 'aria-label': `Lunch every day ${range(p)}`, on: { click: () => {
      for (let d = 1; d <= 5; d++) if (!cover(tt, d).has(i)) tt.cells.push({ id: uid(), day: d, period: p.id, span: 1, type: 'lunch', subjectId: null, kind: 'Lecture', points: 1 });
      ctx.save();
    } } }));
  return el('section', { className: 'panel' }, el('p', { className: 'muted tt-note', textContent: 'Tap a cell to change it.' }), g,
    sel && sel.period < tt.periods.length && cellForm(ctx, tt, redo),
    periodsForm(ctx, tt, redo));
}

function cellForm(ctx, tt, redo) {
  const { sem } = ctx;
  const { day, period: i } = sel, p = tt.periods[i];
  const cur = cover(tt, day).get(i) ?? null;
  const type = el('select', {}, ...[['class', 'Class'], ['lunch', 'Lunch'], ['free', 'ELH'], ['', 'Empty']].map(([v, n]) => el('option', { value: v, textContent: n, selected: v === (cur?.type ?? '') })));
  const subj = subjectSelect(sem, cur?.subjectId ?? '', { required: false });
  const kind = el('select', {}, ...KINDS.map(k => el('option', { value: k, textContent: k, selected: k === (cur?.kind ?? 'Lecture') })));
  const pts = el('input', { type: 'number', min: 1, max: 10, step: 1, value: cur?.points ?? 1 });
  const span = el('input', { type: 'number', min: 1, max: tt.periods.length - i, step: 1, value: cur?.span ?? 1 });
  const msg = el('p', { className: 'tt-err', role: 'alert', hidden: true });
  const fail = t => { msg.textContent = t; msg.hidden = false; };
  const upd = () => { for (const f of [subj, kind, pts]) f.closest('.field').hidden = type.value !== 'class'; };
  type.addEventListener('change', upd);
  const save = () => {
    const n = Math.max(1, Math.min(+span.value | 0, tt.periods.length - i));
    const start = cur ? tt.periods.findIndex(q => q.id === cur.period) : i;
    const used = cover(tt, day, cur?.id);
    if (type.value) for (let k = start; k < start + n; k++) if (used.has(k)) return fail('That would overlap another cell on this day.');
    if (type.value === 'class' && !subj.value) return fail('Pick a subject.');
    tt.cells = tt.cells.filter(c => c.id !== cur?.id);
    if (type.value) tt.cells.push({ id: cur?.id ?? uid(), day, period: tt.periods[start].id, span: n, type: type.value,
      subjectId: type.value === 'class' ? subj.value : null, kind: type.value === 'class' ? kind.value : 'Lecture', points: type.value === 'class' ? Math.max(1, Math.min(10, +pts.value | 0)) : 1 });
    sel = null; ctx.save();
  };
  const f = el('div', { className: 'tt-pop' },
    el('p', {}, el('strong', { textContent: `${DAYS[day - 1]} ${range(p)}` }), cur && cur.period !== p.id ? ' (part of a longer cell)' : ''),
    el('div', { className: 'tt-fields' }, field('Type', type), field('Subject', subj), field('Kind', kind), field('Points', pts), field('Spans (periods)', span)),
    msg, el('div', { className: 'actions' },
      el('button', { type: 'button', className: 'btn small', textContent: 'Save', on: { click: save } }),
      el('button', { type: 'button', className: 'btn small secondary', textContent: 'Cancel', on: { click: () => { sel = null; ctx.rerender(); } } })));
  upd();
  return f;
}

function periodsForm(ctx, tt, redo) {
  const ps = tt.periods;
  const edit = (p, key) => e => {
    const v = e.target.value, next = ps.map(q => (q === p ? { ...q, [key]: v } : q)).sort((a, b) => a.start.localeCompare(b.start));
    if (!v) return redo('Enter a time.');
    if (mins(key === 'start' ? v : p.start) >= mins(key === 'end' ? v : p.end)) return redo('A period must end after it starts.');
    if (next.some((q, k) => k && mins(q.start) < mins(next[k - 1].end))) return redo('Periods cannot overlap.');
    p[key] = v; ps.sort((a, b) => a.start.localeCompare(b.start)); ctx.save();
  };
  const add = () => {
    const s = ps.length ? mins(ps.at(-1).end) : 540;
    if (s + 55 > 1439) return redo('No room after the last period.');
    ps.push({ id: uid(), start: hhmm(s), end: hhmm(s + 55) }); ctx.save();
  };
  const del = p => () => tt.cells.some(c => c.period === p.id) ? redo('Clear the cells in that period first.') : (tt.periods = ps.filter(q => q !== p), ctx.save());
  return el('div', { className: 'tt-periods' }, el('h2', { textContent: 'Periods' }),
    el('p', { className: 'muted tt-note', textContent: 'To change timings from a date, start a new timetable above first.' }),
    ...ps.map((p, i) => el('div', { className: 'tt-prow' }, el('span', { className: 'muted', textContent: `Period ${i + 1}` }),
      el('input', { type: 'time', value: p.start, 'aria-label': `Period ${i + 1} start`, on: { change: edit(p, 'start') } }),
      el('input', { type: 'time', value: p.end, 'aria-label': `Period ${i + 1} end`, on: { change: edit(p, 'end') } }),
      confirmButton('Delete', del(p), 'link-btn danger'))),
    el('div', { className: 'actions' }, el('button', { type: 'button', className: 'btn small secondary', textContent: 'Add period', on: { click: add } })));
}
