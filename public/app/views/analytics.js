// Analytics: read-only. KPI strip, attendance trend, attendance and tests per subject, assignments per week.
import { addDays, weekday, attendanceStats, attendanceSeries, bunk, assignmentStats, testStats, sgpa } from '../core.js';
import { el, empty, kpi, fmtShort, pct, gpa, plural, subjectTag } from '../ui.js';

// Monday-based weeks, latest first: added / done in the week and still open at its end. Pure.
export function weekly(sem, today, n = 8) {
  const monday = d => addDays(d, 1 - weekday(d));
  const first = sem.assignments.reduce((m, a) => (a.added < m ? a.added : m), today);
  const rows = [];
  for (let w = monday(today); w >= monday(first) && rows.length < n; w = addDays(w, -7)) {
    const end = addDays(w, 6), inWeek = d => d && d >= w && d <= end;
    rows.push({ week: w, added: sem.assignments.filter(a => inWeek(a.added)).length, done: sem.assignments.filter(a => inWeek(a.done)).length,
      open: sem.assignments.filter(a => a.added <= end && !(a.done && a.done <= end)).length });
  }
  return rows;
}

const panel = (question, note, ...body) => el('section', { className: 'panel' },
  el('div', { className: 'panel-head' }, el('h2', { textContent: question }), note && el('span', { className: 'muted num', textContent: note })), ...body);

export async function render(root, ctx) {
  const { data, sem, today } = ctx;
  if (!sem.subjects.length) {
    root.append(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' }), ' to see analytics.'));
    return;
  }
  const t = sem.threshold;
  const att = attendanceStats(sem);
  const g = sgpa(sem, data.scale);
  const as = assignmentStats(sem, today);
  const tests = sem.subjects.map(s => ({ s, ...testStats(sem, s.id) }));
  const tScore = tests.reduce((n, x) => n + x.score, 0), tMax = tests.reduce((n, x) => n + x.max, 0), tCount = tests.reduce((n, x) => n + x.count, 0);

  const kpis = el('div', { className: 'kpis' },
    kpi('Attendance', pct(att.pct), att.total ? `${att.attended} of ${att.total} points` : 'Nothing marked yet'),
    kpi('SGPA', gpa(g.sgpa), g.sgpa == null ? 'No grades or tests yet' : `${g.estimated ? 'est. · ' : ''}${plural(g.credits, 'credit')}`),
    kpi('Open assignments', String(as.open), `${as.overdue} overdue`),
    kpi('Average test score', pct(tMax ? tScore / tMax * 100 : null), plural(tCount, 'test')));

  // ---- attendance trend
  const series = attendanceSeries(sem);
  const trendBox = el('div', { className: 'an-chart' });
  const trend = panel(`Is attendance holding above ${t}%?`, series.length ? `Latest ${pct(series.at(-1).pct)}` : null,
    series.length > 1 ? trendBox : empty('Mark attendance on two or more days to see the trend.'));

  // ---- attendance per subject against the threshold
  const subjRows = sem.subjects.map(s => {
    const a = attendanceStats(sem, s.id);
    const b = a.total ? bunk(a.attended, a.total, t) : null;
    const fill = el('span', { className: 'an-fill' }), tick = el('span', { className: 'an-tick' });
    fill.style.width = `${a.pct ?? 0}%`; tick.style.left = `${t}%`;
    return el('li', { 'aria-label': `${s.name}: ${pct(a.pct)}, threshold ${t}%` },
      el('div', { className: 'an-row-top' }, el('span', { className: 'an-name', title: s.name }, subjectTag(sem, s.id, s.name)),
        el('span', { className: 'an-figs' },
          b && el('span', { className: `pill ${b.needed ? 'neg' : 'pos'}`, textContent: b.needed ? `Need ${b.needed} more` : `Can skip ${b.canSkip}` }),
          el('span', { className: 'num an-pct', textContent: pct(a.pct) }))),
      el('div', { className: 'an-track', 'aria-hidden': 'true' }, fill, tick));
  });
  const perSubject = panel(`Which subjects are near the ${t}% line?`, 'Tick marks the threshold',
    att.total ? el('ul', { className: 'an-bars' }, ...subjRows) : empty('No attendance marked yet.'));

  // ---- tests per subject
  const tested = tests.filter(x => x.pct != null).sort((a, b) => b.pct - a.pct);
  const untested = tests.filter(x => x.pct == null).map(x => x.s.name);
  // drawn against 0-100 like the attendance bars, not scaled to the best subject
  const testRows = tested.map(x => {
    const fill = el('span', { className: 'an-fill' });
    fill.style.width = `${Math.min(100, Math.max(0, x.pct))}%`;
    return el('li', { 'aria-label': `${x.s.name}: ${pct(x.pct)}` },
      el('div', { className: 'an-row-top' }, el('span', { className: 'an-name', title: x.s.name }, subjectTag(sem, x.s.id, x.s.name)),
        el('span', { className: 'num an-pct', textContent: pct(x.pct) })),
      el('div', { className: 'an-track', 'aria-hidden': 'true' }, fill));
  });
  const testPanel = panel('How are tests going in each subject?', 'Out of 100%',
    tested.length ? el('ul', { className: 'an-bars' }, ...testRows) : empty('No tests recorded yet.'),
    tested.length && untested.length ? el('p', { className: 'muted an-foot', textContent: `No tests yet: ${untested.join(', ')}` }) : null);

  // ---- assignments per week
  const weeks = sem.assignments.length ? weekly(sem, today) : [];
  const num = v => el('td', { className: 'num', textContent: String(v) });
  const weekPanel = panel('Are assignments piling up?', weeks.length ? `Average ${as.avgDays == null ? '—' : plural(Math.round(as.avgDays), 'day')} to finish` : null,
    weeks.length ? el('div', { className: 'table-wrap' }, el('table', { className: 'list' },
      el('thead', {}, el('tr', {}, el('th', { textContent: 'Week of' }), el('th', { className: 'num', textContent: 'Added' }), el('th', { className: 'num', textContent: 'Done' }), el('th', { className: 'num', textContent: 'Open at week end' }))),
      el('tbody', {}, ...weeks.map((w, i) => el('tr', {}, el('td', { textContent: i === 0 ? `${fmtShort(w.week)} (this week)` : fmtShort(w.week) }), num(w.added), num(w.done), num(w.open))))))
      : empty('No assignments logged yet.'));

  root.append(el('div', { className: 'stack an' }, kpis, trend, el('div', { className: 'cols even' }, perSubject, testPanel), weekPanel));

  // charts.js loads with defer before this module, so this wait is only a safety net
  if (!window.Charts) await new Promise(r => addEventListener('load', r, { once: true }));
  if (!root.contains(trend)) return; // a newer render replaced us while waiting
  const C = window.Charts;
  if (series.length > 1) C.line(trendBox, {
    labels: series.map(p => fmtShort(p.date)), series: [{ name: 'Attendance', values: series.map(p => p.pct) }],
    format: v => pct(v), tickFormat: v => `${v}%`, yTicks: [0, 25, 50, 75, 100], reference: { value: t, label: `${t}% threshold` }, endLabel: true,
  });
}
