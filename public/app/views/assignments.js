// Assignments: the semester dashboard. End-of-day log (Today panel), open list oldest first, done list.
import { daysBetween, addDays, sessionsOn, subjectOf, assignmentStats, age, uid, unmarked } from '../core.js';
import { el, empty, kpi, field, subjectSelect, iconButton, confirmButton, fmtShort, daysAgo, plural, subjectTag } from '../ui.js';

let editing = null; // assignment id being edited inline
let showDone = false; // keeps the Done <details> open across re-renders
let fSub = '', fStat = '', fSort = 'added'; // filters survive re-renders
let focusKey = null; // data-focus value to refocus after the next render (keeps the add-flow going)

const added = n => (n === 0 ? 'added today' : `added ${daysAgo(n)} ago`);

export function render(root, ctx) {
  const { sem, today } = ctx;
  if (!sem.subjects.length) {
    root.append(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' }), ' to start tracking assignments.'));
    return;
  }
  if (editing && !sem.assignments.some(a => a.id === editing)) editing = null;
  if (fSub && !subjectOf(sem, fSub)) fSub = '';

  const st = assignmentStats(sem, today);
  const all = sem.assignments.filter(a => !a.done);
  const week = addDays(today, 7);
  const open = all.filter(a => (!fSub || a.subjectId === fSub) && (fStat === 'overdue' ? a.due && a.due < today : fStat === 'week' ? a.due && a.due <= week : fStat === 'flag' ? a.flag : true))
    .sort((a, b) => (fStat === 'flag' ? (b.flag ? 1 : 0) - (a.flag ? 1 : 0) : 0) || (fSort === 'due' ? (a.due ?? '9').localeCompare(b.due ?? '9') : 0) || a.added.localeCompare(b.added) || (a.due ?? '9').localeCompare(b.due ?? '9'));
  const done = sem.assignments.filter(a => a.done).sort((a, b) => b.done.localeCompare(a.done));

  const add = (subjectId, title, due) => {
    title = title.trim();
    if (!title) return false;
    sem.assignments.push({ id: uid(), subjectId, title, added: today, due: due || null, done: null, notes: '', flag: false });
    ctx.save();
    return true;
  };

  // ---- Today: one add line per subject that had class today (all subjects if none did)
  const classes = sessionsOn(sem, today).filter(s => s.status !== 'cancelled' && subjectOf(sem, s.subjectId));
  const held = [...new Set(classes.map(s => s.subjectId))];
  const subs = (held.length ? held : sem.subjects.map(s => s.id)).map(id => subjectOf(sem, id));
  const todayRows = subs.map(s => {
    const title = el('input', { type: 'text', placeholder: 'What is due?', 'aria-label': `New assignment for ${s.name}`, autocomplete: 'off', 'data-focus': `t:${s.id}` });
    const due = el('input', { type: 'date', 'aria-label': `Due date for ${s.name}, optional` });
    const n = open.filter(a => a.subjectId === s.id).length;
    return el('form', { className: 'as-today-row', on: { submit: e => { e.preventDefault(); focusKey = `t:${s.id}`; if (!add(s.id, title.value, due.value)) { focusKey = null; title.focus(); } } } },
      el('div', { className: 'as-subj' }, subjectTag(sem, s.id, s.name), el('span', { className: 'muted num', textContent: `${n} open` })),
      title, due, el('button', { type: 'submit', className: 'btn secondary', textContent: 'Add' }));
  });
  const todayPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Anything due from today?' }),
      el('span', { className: 'muted', textContent: held.length ? plural(classes.length, 'class', 'classes') + ' today' : 'No classes today, showing all subjects' })),
    el('div', { className: 'as-today' }, ...todayRows));

  // ---- Open list
  const editRow = a => {
    const sub = subjectSelect(sem, a.subjectId, { 'aria-label': 'Subject' });
    const t = el('input', { type: 'text', value: a.title, 'aria-label': 'Title', 'data-focus': `e:${a.id}` });
    const ad = el('input', { type: 'date', value: a.added, required: true, 'aria-label': 'Added on' });
    const d = el('input', { type: 'date', value: a.due ?? '', 'aria-label': 'Due date' });
    const dn = a.done && el('input', { type: 'date', value: a.done, required: true, 'aria-label': 'Done on' });
    const nt = el('textarea', { value: a.notes ?? '', 'aria-label': 'Notes' });
    const fl = el('input', { type: 'checkbox', checked: !!a.flag });
    const err = el('span', { className: 'neg', role: 'alert' });
    const commit = () => {
      if (!t.value.trim() || !ad.value) { t.focus(); return; }
      if (dn && (!dn.value || dn.value < ad.value)) { err.textContent = 'Done date cannot be before the added date.'; dn.focus(); return; }
      Object.assign(a, { subjectId: sub.value, title: t.value.trim(), added: ad.value, due: d.value || null, notes: nt.value.trim(), flag: fl.checked });
      if (dn) a.done = dn.value;
      editing = null; ctx.save();
    };
    const cancel = () => { editing = null; ctx.rerender(); };
    for (const x of [t, ad, d, dn, sub]) x?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') cancel(); });
    focusKey ??= `e:${a.id}`;
    return el('li', { className: 'as-row editing' }, el('div', { className: 'as-edit' },
      field('Subject', sub), field('Title', t), field('Added', ad), field('Due', d), dn && field('Done', dn), field('Notes', nt),
      el('label', { className: 'as-flag-edit' }, fl, ' Priority'), err,
      el('button', { type: 'button', className: 'btn small', textContent: 'Save', on: { click: commit } }),
      el('button', { type: 'button', className: 'link-btn', textContent: 'Cancel', on: { click: cancel } })));
  };
  const flagBtn = a => el('button', { type: 'button', className: 'as-flag', 'aria-pressed': String(!!a.flag), 'aria-label': `Priority: ${a.title}`, title: 'Toggle priority', textContent: 'Priority',
    on: { click: () => { a.flag = !a.flag; ctx.save(); } } });
  const notes = a => a.notes && el('div', { className: 'as-notes muted', textContent: a.notes });
  const undel = a => () => { sem.assignments = sem.assignments.filter(x => x !== a); ctx.save({ undo: `Deleted "${a.title}"` }); };
  const row = a => {
    const s = subjectOf(sem, a.subjectId);
    const n = age(a, today);
    const check = el('input', { type: 'checkbox', 'aria-label': `Mark "${a.title}" done`, on: { change: () => { a.done = today; ctx.save(); } } });
    if (editing === a.id) return editRow(a);
    const over = a.due && a.due < today, dueToday = a.due === today;
    return el('li', { className: 'as-row' },
      el('label', { className: 'as-check' }, check),
      el('div', { className: 'as-main' }, el('div', { className: 'as-title', textContent: a.title }, a.flag && el('span', { className: 'pill warn', textContent: 'Priority' })),
        el('div', { className: 'muted' }, s ? subjectTag(sem, s.id, s.name) : '—'), notes(a)),
      el('div', { className: 'as-due' },
        a.due ? el('span', { className: 'num', textContent: `Due ${fmtShort(a.due)}` }) : el('span', { className: 'muted', textContent: 'No due date' }),
        over ? el('span', { className: 'pill neg', textContent: `Overdue ${daysAgo(daysBetween(a.due, today))}` }) : dueToday && el('span', { className: 'pill warn', textContent: 'Due today' })),
      el('div', { className: 'as-age num', title: a.added }, el('span', { className: 'as-fig', textContent: daysAgo(n) }), el('span', { className: 'muted', textContent: n === 0 ? 'added' : 'ago' })),
      el('div', { className: 'as-act' }, flagBtn(a), iconButton('edit', `Edit "${a.title}"`, () => { editing = a.id; focusKey = `e:${a.id}`; ctx.rerender(); }),
        confirmButton('Delete', undel(a))));
  };
  const sel = (label, opts, val, set) => el('select', { 'aria-label': label, on: { change: e => { set(e.target.value); ctx.rerender(); } } }, ...opts.map(([v, n]) => el('option', { value: v, textContent: n, selected: v === val })));
  const openPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h2', { textContent: fSort === 'due' ? 'Open, by due date' : 'Open, oldest first' }), el('span', { className: 'muted num', textContent: open.length === all.length ? String(all.length) : `${open.length} of ${all.length}` })),
    el('div', { className: 'as-filters' }, sel('Subject', [['', 'All subjects'], ...sem.subjects.map(x => [x.id, x.name])], fSub, v => { fSub = v; }),
      sel('Status', [['', 'All open'], ['overdue', 'Overdue'], ['week', 'Due this week'], ['flag', 'Priority']], fStat, v => { fStat = v; }),
      sel('Sort', [['added', 'Oldest first'], ['due', 'Due date']], fSort, v => { fSort = v; })),
    open.length ? el('ul', { className: 'as-list' }, ...open.map(row)) : empty(all.length ? 'Nothing matches these filters.' : 'Nothing open. Add what is due above.'));

  // ---- Done
  const doneRow = a => editing === a.id ? editRow(a) : el('li', { className: 'as-row done' },
    el('div', { className: 'as-main' }, el('div', { className: 'as-title', textContent: a.title }, a.flag && el('span', { className: 'pill warn', textContent: 'Priority' })), el('div', { className: 'muted' }, subjectOf(sem, a.subjectId) ? subjectTag(sem, a.subjectId, subjectOf(sem, a.subjectId).name) : '—'), notes(a)),
    el('div', { className: 'as-due muted num', textContent: `Done ${fmtShort(a.done)}` }),
    el('div', { className: 'as-age num' }, el('span', { textContent: `took ${daysAgo(age(a, today))}` })),
    el('div', { className: 'as-act' }, el('button', { type: 'button', className: 'link-btn', textContent: 'Reopen', on: { click: () => { a.done = null; ctx.save(); } } }),
      iconButton('edit', `Edit "${a.title}"`, () => { editing = a.id; showDone = true; focusKey = `e:${a.id}`; ctx.rerender(); }),
      confirmButton('Delete', undel(a))));
  const donePanel = el('details', { className: 'panel as-done', open: showDone, on: { toggle: e => { showDone = e.target.open; } } }, el('summary', {}, el('h2', { textContent: `Done (${done.length})` })),
    done.length ? el('ul', { className: 'as-list' }, ...done.map(doneRow)) : empty('Nothing finished yet.'));

  // ---- General add
  const gs = subjectSelect(sem, subs[0]?.id, { 'aria-label': 'Subject' }), gt = el('input', { type: 'text', required: true, autocomplete: 'off' }), gd = el('input', { type: 'date' });
  const addPanel = el('form', { className: 'panel', on: { submit: e => { e.preventDefault(); add(gs.value, gt.value, gd.value); } } },
    el('div', { className: 'panel-head' }, el('h2', { textContent: 'Add an assignment' })),
    el('div', { className: 'inline-form as-add' }, field('Subject', gs), field('Title', gt), field('Due date (optional)', gd),
      el('button', { type: 'submit', className: 'btn', textContent: 'Add' })));

  const un = unmarked(sem, today).filter(x => x.date < today);
  root.append(el('div', { className: 'stack' },
    el('div', { className: 'as-top' }, el('a', { className: 'btn', href: `#close/${today}`, textContent: 'Close the day' })),
    un.length > 0 && el('div', { className: 'as-warn' }, el('span', { textContent: `${plural(un.length, 'class', 'classes')} on earlier days ${un.length === 1 ? 'isn\'t' : 'aren\'t'} marked. ` }),
      el('a', { href: `#attendance/${un[0].date}`, textContent: 'Mark them' })),
    el('div', { className: 'kpis' },
      kpi('Open', String(st.open)), kpi('Overdue', String(st.overdue)),
      kpi('Oldest open', st.oldest == null ? '—' : daysAgo(st.oldest)),
      kpi('Average to finish', st.avgDays == null ? '—' : `${st.avgDays.toFixed(1)} days`, st.done ? `${st.done} done` : undefined)),
    todayPanel, openPanel, addPanel, donePanel));

  if (focusKey) { const k = focusKey; focusKey = null; root.querySelector(`[data-focus="${CSS.escape(k)}"]`)?.focus(); }
}
