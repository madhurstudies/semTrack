// Attendance: mark one day's classes, see what is still unmarked, and where each subject stands against the threshold.
import { isDate, addDays, inSemester, sessionsOn, setAttendance, markDay, unmarked, attendanceStats, bunk, outlook, skipBudget, weekday, parse, iso, DAYS, KINDS, subjectOf, allSlots } from '../core.js';
import { el, fmtDate, fmtDay, plural, pct, iconButton, field, subjectSelect, empty, subjectTag } from '../ui.js';

const LABELS = { present: 'Present', absent: 'Absent', cancelled: 'NA' };
const NA_HINT = "Not held, doesn't count";
let lastExtra = null;     // last extra class added {subjectId,start,end,kind,points}, pre-fills the form
const pending = new Map(); // `${date}|${row.key}` → points chosen for a class not marked yet (survives re-renders)
let target = null;         // predictor target %, kept across re-renders
let calMonth = null;       // 'YYYY-MM' shown in the calendar (null = month of the selected day)
let refocus = null;        // data-f of the control to focus after the next render (save() rebuilds the view)

// Pure helpers.
export const usesPoints = (sem, subjectId = null) =>
  [...allSlots(sem), ...sem.attendance].some(x => (!subjectId || x.subjectId === subjectId) && x.points > 1);
export function standing(attended, total, threshold, unit) {
  if (!total) return null;
  const { canSkip, needed } = bunk(attended, total, threshold);
  const word = n => (n === 1 ? unit : unit === 'class' ? 'classes' : 'points');
  return needed ? { text: `Need ${needed} more ${word(needed)}`, cls: 'neg' } : { text: `Can skip ${canSkip} ${word(canSkip)}`, cls: canSkip ? 'pos' : 'warn' };
}

export function render(root, ctx) {
  const { sem, today } = ctx;
  const date = isDate(ctx.sub) ? ctx.sub : today;
  const go = d => ctx.go(`#attendance/${d}`);
  if (!sem.subjects.length) {
    root.append(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' })));
    return;
  }
  root.append(el('div', { className: 'stack att-view' },
    el('div', { className: 'cols att-cols' }, dayPanel(ctx, date, go), unmarkedPanel(sem, today, go)),
    calendarPanel(sem, date, today, go),
    predictorPanel(sem)));
  if (refocus) { root.querySelector(`[data-f="${CSS.escape(refocus)}"]`)?.focus(); refocus = null; }
}

function dayPanel(ctx, date, go) {
  const { sem, today } = ctx;
  const picker = el('input', { type: 'date', value: date, className: 'att-date', 'aria-label': 'Date',
    min: sem.start || null, max: sem.end || null, on: { change: e => isDate(e.target.value) && go(e.target.value) } });
  const head = el('div', { className: 'panel-head att-head' },
    el('div', {}, el('h2', { textContent: fmtDay(date) }), el('p', { className: 'muted att-note', textContent: date === today ? 'Today' : fmtDate(date) })),
    el('div', { className: 'att-nav' },
      iconButton('left', 'Previous day', () => go(addDays(date, -1)), 'icon-btn'), picker,
      iconButton('right', 'Next day', () => go(addDays(date, 1)), 'icon-btn'),
      date !== today && el('button', { type: 'button', className: 'link-btn', textContent: 'Today', on: { click: () => go(today) } })));

  const rows = sessionsOn(sem, date);
  const extra = extraForm(ctx, date, rows);
  const inside = inSemester(sem, date);
  const body = [];
  if (!sem.start || !sem.end) body.push(empty('Semester dates are not set. ', el('a', { href: '#settings', textContent: 'Set them in settings' })));
  else if (!inside) body.push(empty(`This day is outside the semester (${fmtDate(sem.start)} – ${fmtDate(sem.end)}).`));
  else if (!rows.length) body.push(empty('No classes on this day. Add an extra class below if there was one.'));
  if (rows.length) body.push(el('ul', { className: 'att-rows' }, rows.map(r => sessionRow(ctx, date, r, extra.fill))));
  if (inside) {
    const all = (status, undo) => () => {
      markDay(sem, date, status);
      for (const r of rows) { // apply points picked before marking
        const k = `${date}|${r.key}`;
        if (!r.record && pending.has(k)) setAttendance(sem, { date, slotId: r.slotId, subjectId: r.subjectId, start: r.start, end: r.end, kind: r.kind, points: pending.get(k), status });
        pending.delete(k);
      }
      ctx.save({ undo });
    };
    body.push(el('div', { className: 'actions att-actions' },
      rows.length > 0 && el('button', { type: 'button', className: 'btn small', textContent: 'Mark all present', on: { click: all('present', `Marked all present on ${fmtDay(date)}`) } }),
      rows.length > 0 && el('button', { type: 'button', className: 'btn small secondary', textContent: date === today ? 'No classes today' : 'No classes this day', title: `Marks every class NA. ${NA_HINT}`, on: { click: all('cancelled', `Marked all NA on ${fmtDay(date)}`) } })),
      extra);
  }
  return el('section', { className: 'panel' }, head, ...body);
}

function sessionRow(ctx, date, r, makeup) {
  const { sem } = ctx;
  const name = subjectOf(sem, r.subjectId)?.name ?? 'Subject';
  const k = `${date}|${r.key}`;
  const points = r.record ? r.points : pending.get(k) ?? r.points;
  const mark = (status, pts = r.record ? r.points : pending.get(k) ?? r.points) => setAttendance(sem, { id: r.record?.id, date, slotId: r.slotId, subjectId: r.subjectId, start: r.start, end: r.end, kind: r.kind, points: pts, status });

  const shown = el('span', { className: 'num', textContent: points });
  const step = d => () => {
    const p = Math.min(10, Math.max(1, (r.record ? r.points : pending.get(k) ?? r.points) + d));
    if (r.record) { mark(r.status, p); refocus = `${r.key}:${d}`; ctx.save(); return; }
    pending.set(k, p); shown.textContent = p;
    minus.disabled = p <= 1; plus.disabled = p >= 10;
  };
  const minus = el('button', { type: 'button', className: 'step-btn', textContent: '−', 'aria-label': `Fewer points for ${name}`, 'data-f': `${r.key}:-1`, disabled: points <= 1, on: { click: step(-1) } });
  const plus = el('button', { type: 'button', className: 'step-btn', textContent: '+', 'aria-label': `More points for ${name}`, 'data-f': `${r.key}:1`, disabled: points >= 10, on: { click: step(1) } });

  const seg = el('div', { className: 'seg', role: 'group', 'aria-label': `${name} status` },
    Object.entries(LABELS).map(([s, label]) => el('button', {
      type: 'button', className: `seg-${s}`, textContent: label, title: s === 'cancelled' ? NA_HINT : null, 'aria-label': s === 'cancelled' ? `NA for ${name}. ${NA_HINT}` : null, 'aria-pressed': String(r.status === s), 'data-f': `${r.key}:${s}`,
      on: { click: () => { mark(r.status === s ? null : s); pending.delete(k); refocus = `${r.key}:${s}`; ctx.save(r.extra && r.status === s ? { undo: `Removed extra ${name} class` } : undefined); } },
    })));

  return el('li', { className: 'att-row' },
    el('div', { className: 'att-what' },
      el('span', { className: 'num att-time', textContent: r.start ? `${r.start}–${r.end || '—'}` : '—' }),
      el('div', {}, el('div', { className: 'att-subj' }, subjectOf(sem, r.subjectId) ? subjectTag(sem, r.subjectId, name) : name),
        el('div', { className: 'muted att-kind' }, r.kind, r.extra && ' · extra class',
          r.status === 'cancelled' && r.slotId && [' · ', el('button', { type: 'button', className: 'link-btn', textContent: 'Add make-up', on: { click: () => makeup(r) } })]))),
    el('div', { className: 'att-ctl' },
      el('div', { className: 'step', role: 'group', 'aria-label': `Points for ${name}` }, minus, shown, el('span', { className: 'muted', textContent: points === 1 ? 'pt' : 'pts' }), plus),
      seg));
}

function extraForm(ctx, date, rows) {
  const { sem } = ctx;
  const subj = subjectSelect(sem);
  const day = el('input', { type: 'date', value: date, required: true, min: sem.start || null, max: sem.end || null });
  const start = el('input', { type: 'time', required: true }), end = el('input', { type: 'time', required: true });
  const kind = el('select', {}, KINDS.map(k => el('option', { value: k, textContent: k })));
  const points = el('input', { type: 'number', min: 1, max: 10, step: 1, value: 1, required: true, className: 'num' });
  const status = el('select', {}, [['present', 'Present'], ['absent', 'Absent']].map(([v, t]) => el('option', { value: v, textContent: t })));
  const slots = rows.filter(r => r.slotId);
  const repl = el('select', {}, el('option', { value: '', textContent: 'Nothing (an additional class)' }),
    slots.map(r => el('option', { value: r.key, textContent: `${r.start}–${r.end} ${subjectOf(sem, r.subjectId)?.name ?? 'Subject'} (${r.kind})` })));
  repl.selectedIndex = 0;
  const set = x => { subj.value = x.subjectId; start.value = x.start; end.value = x.end; kind.value = x.kind; points.value = x.points; };
  if (lastExtra) set(lastExtra);
  const form = el('form', { className: 'inline-form', on: { submit: e => {
    e.preventDefault();
    if (end.value <= start.value) { end.setCustomValidity('End must be after start'); end.reportValidity(); return; }
    const rec = { subjectId: subj.value, start: start.value, end: end.value, kind: kind.value, points: Number(points.value) };
    setAttendance(sem, { ...rec, date: day.value, status: status.value });
    const r = slots.find(x => x.key === repl.value);
    if (r) setAttendance(sem, { id: r.record?.id, date, slotId: r.slotId, subjectId: r.subjectId, start: r.start, end: r.end, kind: r.kind, points: r.points, status: 'cancelled' });
    lastExtra = rec;
    ctx.save({ undo: 'Added extra class' });
  } } },
  field('Date', day), field('Subject', subj), field('Start', start), field('End', end), field('Kind', kind), field('Points', points),
  field('Status', status), field('Replaces', repl, 'That class is marked NA'),
  el('button', { className: 'btn', textContent: 'Add' }));
  end.addEventListener('input', () => end.setCustomValidity(''));
  const box = el('details', { className: 'att-extra' }, el('summary', { textContent: 'Add extra class' }),
    el('p', { className: 'muted', textContent: 'Clearing its mark removes it.' }), form);
  box.fill = r => { set(r); day.value = date; repl.selectedIndex = 0; box.open = true; box.scrollIntoView({ block: 'center' }); start.focus(); };
  return box;
}

function unmarkedPanel(sem, today, go) {
  const list = unmarked(sem, today);
  const byDate = new Map();
  for (const u of list) byDate.set(u.date, (byDate.get(u.date) ?? 0) + 1);
  const dates = [...byDate].sort(([a], [b]) => b.localeCompare(a));
  const CAP = 10;
  return el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Not marked yet' }),
      el('span', { className: 'muted num', textContent: plural(list.length, 'class', 'classes') })),
    dates.length ? el('ul', { className: 'att-todo' }, dates.slice(0, CAP).map(([d, n]) => el('li', {},
      el('button', { type: 'button', className: 'att-jump', on: { click: () => go(d) } },
        el('span', { textContent: fmtDay(d) }), el('span', { className: 'muted num', textContent: plural(n, 'class', 'classes') })))))
      : empty(sem.start ? 'Every class up to today is marked.' : 'Nothing to mark until the semester dates are set.'),
    dates.length > CAP && el('p', { className: 'muted att-more', textContent: `and ${plural(dates.length - CAP, 'earlier day')}` }));
}

const MARKS = { present: '●', absent: '×', cancelled: '–', unmarked: '!', none: '', future: '', out: '' };
function calendarPanel(sem, date, today, go) {
  const slot = el('section', { className: 'panel att-cal' });
  const draw = () => {
    const ym = calMonth ?? date.slice(0, 7), first = `${ym}-01`, lead = weekday(first) - 1;
    const dim = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();
    const shift = n => { const d = parse(first); d.setMonth(d.getMonth() + n); calMonth = iso(d).slice(0, 7); draw(); };
    const cells = DAYS.map(d => el('div', { className: 'cal-dow', textContent: d[0], 'aria-hidden': 'true' }));
    for (let i = 0; i < lead; i++) cells.push(el('div'));
    for (let n = 1; n <= dim; n++) {
      const d = `${ym}-${String(n).padStart(2, '0')}`, rows = inSemester(sem, d) ? sessionsOn(sem, d) : null;
      const c = { present: 0, absent: 0, cancelled: 0, unmarked: 0 };
      for (const r of rows ?? []) c[r.status ?? 'unmarked']++;
      const st = !rows ? 'out' : !rows.length ? 'none' : c.cancelled === rows.length ? 'cancelled' : c.absent ? 'absent'
        : c.unmarked ? (d <= today ? 'unmarked' : 'future') : 'present';
      const what = rows?.length ? Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${v} ${k === 'unmarked' ? 'not marked' : k === 'cancelled' ? 'NA' : k}`).join(', ') : rows ? 'no classes' : 'outside semester';
      cells.push(el('button', { type: 'button', className: `cal-day cal-${st}${d === date ? ' sel' : ''}${d === today ? ' today' : ''}`, 'aria-label': `${fmtDay(d)}: ${what}`,
        'aria-current': d === date ? 'date' : null, on: { click: () => go(d) } },
        el('span', { className: 'num', textContent: n }), el('span', { className: 'cal-mark', textContent: MARKS[st], 'aria-hidden': 'true' })));
    }
    slot.replaceChildren(
      el('div', { className: 'panel-head' }, el('h2', { textContent: new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }),
        el('div', { className: 'att-nav' }, iconButton('left', 'Previous month', () => shift(-1), 'icon-btn'), iconButton('right', 'Next month', () => shift(1), 'icon-btn'))),
      el('div', { className: 'cal-grid' }, cells),
      el('p', { className: 'muted cal-key', textContent: '● all present  × some absent  ! not marked  – NA' }));
  };
  draw();
  return slot;
}

function predictorPanel(sem) {
  const t0 = target ?? sem.threshold;
  const slot = el('section', { className: 'panel' });
  const input = el('input', { type: 'number', min: 1, max: 99, step: 1, value: t0, className: 'num att-target', id: 'att-target',
    on: { input: e => { const v = Number(e.target.value); if (v >= 1 && v <= 99) { target = v; fill(v); } } } });
  const body = el('div', { className: 'table-wrap' });
  const fill = t => {
    const line = (label, id, cls) => {
      const s = attendanceStats(sem, id), o = outlook(sem, id), b = skipBudget(sem, id, t);
      const u = usesPoints(sem, id) ? 'point' : 'class', st = standing(s.attended, s.total, t, u);
      const end = b.canSkip == null ? null : b.reachable ? { text: `Can miss ${b.canSkip} of the ${b.remaining} left`, cls: b.canSkip ? 'pos' : 'warn' } : { text: `Can't reach ${t}% any more`, cls: 'neg' };
      const pill = x => x ? el('span', { className: `pill ${x.cls}`, textContent: x.text }) : el('span', { className: 'muted', textContent: '—' });
      return el('tr', { className: cls },
        el('td', {}, id ? subjectTag(sem, id, label) : label),
        el('td', { className: 'num', 'data-label': 'Now', textContent: s.total ? `${pct(s.pct)} (${s.attended}/${s.total})` : '—' }),
        el('td', {}, pill(st)), el('td', {}, pill(end)),
        el('td', { className: `num${o.best != null && o.best < t ? ' neg' : ''}`, 'data-label': 'Best possible', textContent: pct(o.best) }));
    };
    body.replaceChildren(el('table', { className: 'list att-table' },
      el('thead', {}, el('tr', {}, ['Subject', 'Current', 'Right now', 'By semester end', 'Best possible'].map((h, i) => el('th', { className: i === 1 || i === 4 ? 'num' : null, textContent: h })))),
      el('tbody', {}, sem.subjects.map(s => line(s.name, s.id))),
      el('tfoot', {}, line('Overall', null, 'att-total'))));
  };
  fill(t0);
  slot.append(el('div', { className: 'panel-head' }, el('h2', { textContent: 'Can I skip?' }),
    el('label', { className: 'att-tl', htmlFor: 'att-target' }, 'Target attendance %', input)), body);
  return slot;
}
