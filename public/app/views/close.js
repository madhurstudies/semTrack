// Close the day (#close/YYYY-MM-DD): mark that day's classes, then log what was set. One screen, no tabs.
import { isDate, inSemester, sessionsOn, setAttendance, subjectOf, uid } from '../core.js';
import { el, field, empty, fmtDay, fmtShort, plural, subjectTag } from '../ui.js';

let focusKey = null;
const LABEL = { present: 'Present', absent: 'Absent', cancelled: 'NA' };

export function render(root, ctx) {
  const { sem, today } = ctx;
  const date = isDate(ctx.sub) ? ctx.sub : today;
  if (!sem.subjects.length) { root.append(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' }), ' first.')); return; }

  const inSem = inSemester(sem, date);
  const rows = (inSem ? sessionsOn(sem, date) : []).filter(s => subjectOf(sem, s.subjectId));
  const mark = (s, status) => setAttendance(sem, { id: s.record?.id, date, slotId: s.slotId, subjectId: s.subjectId, start: s.start, end: s.end, kind: s.kind, points: s.points, status });

  const classRow = s => el('li', { className: 'cl-row' },
    el('div', { className: 'cl-main' }, el('div', {}, subjectTag(sem, s.subjectId, subjectOf(sem, s.subjectId).name)),
      el('div', { className: 'muted num', textContent: `${s.start}–${s.end} · ${s.kind} · ${plural(s.points, 'point')}` })),
    el('div', { className: 'seg', role: 'group', 'aria-label': `Attendance for ${subjectOf(sem, s.subjectId).name}` },
      ...['present', 'absent', 'cancelled'].map(st => el('button', { type: 'button', className: `seg-${st}`, textContent: LABEL[st], title: st === 'cancelled' ? "Not held, doesn't count" : null, 'aria-pressed': String(s.status === st),
        on: { click: () => { mark(s, s.status === st ? null : st); ctx.save(); } } }))));
  const todo = rows.filter(s => !s.record);
  const step1 = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: '1. Mark today\'s classes' }),
      todo.length > 0 && el('button', { type: 'button', className: 'btn secondary small', textContent: 'Mark the rest present',
        on: { click: () => { for (const s of todo) mark(s, 'present'); ctx.save({ undo: `Marked ${plural(todo.length, 'class', 'classes')} present` }); } } })),
    rows.length ? el('ul', { className: 'cl-list' }, ...rows.map(classRow))
      : empty(inSem ? 'No classes on this day.' : 'This date is outside the semester, so there is nothing to mark.'));

  // step 2: one add line per subject that had a class (all subjects when nothing was held)
  const held = [...new Set(rows.filter(s => s.status !== 'cancelled').map(s => s.subjectId))];
  const subs = (held.length ? held : sem.subjects.map(s => s.id)).map(id => subjectOf(sem, id));
  const addedToday = sem.assignments.filter(a => a.added === date);
  const subRow = s => {
    const title = el('input', { type: 'text', placeholder: 'What is due?', 'aria-label': `New assignment for ${s.name}`, autocomplete: 'off', 'data-focus': `t:${s.id}` });
    const due = el('input', { type: 'date', 'aria-label': `Due date for ${s.name}, optional` });
    const nt = el('input', { type: 'text', placeholder: 'Notes or link (optional)', 'aria-label': `Notes for ${s.name}`, autocomplete: 'off' });
    const mine = addedToday.filter(a => a.subjectId === s.id);
    return el('li', { className: 'cl-sub' },
      el('form', { className: 'cl-add', on: { submit: e => {
        e.preventDefault();
        if (!title.value.trim()) { title.focus(); return; }
        sem.assignments.push({ id: uid(), subjectId: s.id, title: title.value.trim(), added: date, due: due.value || null, done: null, notes: nt.value.trim(), flag: false });
        focusKey = `t:${s.id}`; ctx.save();
      } } }, el('strong', { className: 'cl-name' }, subjectTag(sem, s.id, s.name)), title, due, nt, el('button', { type: 'submit', className: 'btn secondary', textContent: 'Add' })),
      mine.length > 0 && el('ul', { className: 'cl-added muted' }, ...mine.map(a => el('li', { textContent: a.title + (a.due ? ` · due ${fmtShort(a.due)}` : '') }))));
  };
  const step2 = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: '2. Anything due?' }), el('span', { className: 'muted', textContent: held.length ? '' : 'Showing all subjects' })),
    el('ul', { className: 'cl-subs' }, ...subs.map(subRow)));

  root.append(el('div', { className: 'stack' },
    el('h2', { className: 'cl-title', textContent: `Close ${fmtDay(date)}` }), step1, step2,
    el('div', { className: 'actions' }, el('button', { type: 'button', className: 'btn', textContent: 'Done', on: { click: () => ctx.go('#assignments') } }))));
  if (focusKey) { const k = focusKey; focusKey = null; root.querySelector(`[data-focus="${CSS.escape(k)}"]`)?.focus(); }
}
