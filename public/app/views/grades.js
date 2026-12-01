// Grades guide: what you need for your target, per-subject shares, marks needed, rules, and official result entry.
import { testStats, subjectGrade, sgpa, targetPlan } from '../core.js';
import { PROGRAMME_CREDITS, GRADING } from '../syllabus.js';
import { el, empty, pct, gpa, plural, subjectTag } from '../ui.js';

const panel = (question, note, ...body) => el('section', { className: 'panel' },
  el('div', { className: 'panel-head' }, el('h2', { textContent: question }), note && el('span', { className: 'muted num', textContent: note })), ...body);
const th = (t, num) => el('th', { className: num ? 'num' : '', textContent: t });
const td = (t, num) => el('td', { className: num ? 'num' : '', textContent: t });
const table = (head, rows) => el('div', { className: 'table-wrap' }, el('table', { className: 'list' },
  el('thead', {}, el('tr', {}, ...head.map(([t, n]) => th(t, n)))), el('tbody', {}, ...rows)));

// lowest scale grade whose point is at or above gp (scale is sorted high to low)
const gradeAtLeast = (scale, gp) => [...scale].reverse().find(g => g.gp >= gp - 1e-9) ?? null;

export function render(root, ctx) {
  const { data, sem, save } = ctx;
  const scale = data.scale;
  if (!sem.subjects.length) {
    root.append(empty('No subjects yet. ', el('a', { href: '#settings/subjects', textContent: 'Add subjects in settings' }), ' to see the grading guide.'));
    return;
  }
  const est = sgpa(sem, scale);
  const rows = sem.subjects.map(s => ({ s, t: testStats(sem, s.id), g: subjectGrade(sem, s, scale), ca: s.ca ?? 40 }));
  const totalCr = sem.subjects.reduce((n, s) => n + (s.credits > 0 ? s.credits : 0), 0);

  // ---- target
  const input = el('input', { type: 'number', min: 0, max: 10, step: 0.01, value: data.target ?? '', 'aria-label': 'Target CGPA', className: 'gr-target',
    on: { change: e => { const v = e.target.value === '' ? null : Math.min(10, Math.max(0, Number(e.target.value))); data.target = Number.isFinite(v) ? v : null; save(); } } });
  const plan = data.target != null ? targetPlan(data, data.target, PROGRAMME_CREDITS) : null;
  let msg = 'Enter a target CGPA to see what the remaining credits need.', needGp = null;
  if (plan) {
    const t = data.target.toFixed(2);
    if (plan.need == null) msg = `All ${PROGRAMME_CREDITS} credits are counted: CGPA ${gpa(plan.done ? plan.earned / plan.done : null)}.`;
    else if (plan.need <= 0) msg = `Target ${t} is already secured, whatever the remaining ${plural(plan.left, 'credit')} give.`;
    else if (plan.need > 10) msg = `Target ${t} is not reachable any more: it would need an average above 10 over the remaining ${plural(plan.left, 'credit')}.`;
    else {
      needGp = plan.need; const g = gradeAtLeast(scale, plan.need);
      msg = `To finish with ${t}, the remaining ${plural(plan.left, 'credit')} need an average grade point of ${plan.need.toFixed(2)}${g ? `, about ${g.grade} in every course` : ''}.`;
    }
  }
  const targetPanel = panel('What do I need for my target CGPA?', plan ? `${plan.done} of ${PROGRAMME_CREDITS} credits counted` : null,
    el('label', { className: 'gr-field' }, el('span', { className: 'muted', textContent: 'Target CGPA' }), input),
    el('p', { className: 'gr-msg', textContent: msg }),
    el('p', { className: 'muted gr-foot' }, 'Counted credits come from Earlier semesters on the ', el('a', { href: '/app/', textContent: 'home page' }), ' plus semesters with the result declared.'));

  // ---- this semester
  const cur = est.sgpa, goal = needGp == null ? null : Math.max(needGp, cur ?? 0), goalG = goal == null ? null : gradeAtLeast(scale, goal);
  const semRows = rows.map(({ s, t, g, ca }) => el('tr', {},
    el('td', { className: 'gr-name' }, subjectTag(sem, s.id, s.name)), td(s.credits > 0 ? String(s.credits) : '—', 1),
    td(s.credits > 0 && totalCr ? pct(s.credits / totalCr * 100, 0) : '—', 1), td(`${ca} / ${100 - ca}`, 1), td(pct(t.pct), 1),
    td(g ? `${g.grade}${g.estimated ? ' est.' : ''}` : '—', 1), td(goalG ? `${goalG.grade} (${goalG.gp})` : '—', 1)));
  const uniform = scale.filter(g => ['O', 'A+', 'A', 'B+'].includes(g.grade));
  const semPanel = panel('How does each subject count this semester?', cur == null ? 'No grade estimate yet' : `SGPA ${gpa(cur)}${est.estimated ? ' est.' : ''}`,
    table([['Subject'], ['Credits', 1], ['SGPA share', 1], ['CA / ESE %', 1], ['Tests', 1], ['Grade', 1], ['For target', 1]], semRows),
    el('p', { className: 'muted gr-foot', textContent: goalG ? `"For target" is the grade each course needs if all earn the same, to reach ${goal.toFixed(2)} (the larger of the target need and your SGPA so far).` : 'Set a reachable target above to see "for target".' }),
    el('p', { className: 'gr-uni' }, el('span', { className: 'muted', textContent: 'If every course gets' }),
      ...uniform.map(g => el('span', { className: 'num' }, `${g.grade} `, el('b', { textContent: `→ ${gpa(g.gp)}` })))));

  // ---- marks needed
  const tg = goalG ?? gradeAtLeast(scale, 9);
  const need = rows.filter(r => r.t.pct != null).map(({ s, t, ca }) => {
    const c = ca / 100, e = c >= 1 ? null : (tg.min - c * t.pct) / (1 - c);
    return el('tr', {}, el('td', { className: 'gr-name' }, subjectTag(sem, s.id, s.name)), td(pct(t.pct), 1), td(e == null ? '—' : e <= 0 ? '0.0%' : e > 100 ? 'Over 100%' : pct(e), 1));
  });
  const needPanel = panel(`What end-sem % do I need for ${tg.grade}?`, `${tg.grade} starts near ${tg.min}%`,
    need.length ? table([['Subject'], ['Tests so far', 1], ['End-sem % needed', 1]], need) : empty('Record tests to estimate the end-sem marks needed.'),
    el('p', { className: 'muted gr-foot', textContent: 'Estimate only: grading is relative, so the real cut-offs move with the class. Assumes your CA % equals your test average.' }));

  // ---- rules and scale
  const rulesPanel = panel('How is grading done?', null,
    el('ul', { className: 'gr-rules' }, el('li', { textContent: `Scale: ${GRADING.scale}` }), ...GRADING.rules.map(r => el('li', { textContent: r }))),
    table([['Grade'], ['Min %', 1], ['Grade point', 1]], scale.map(g => el('tr', {}, td(g.grade), td(String(g.min), 1), td(String(g.gp), 1)))),
    el('p', { className: 'muted gr-foot', textContent: 'The scale can be edited on the home page.' }));

  // ---- result entry
  const done = el('input', { type: 'checkbox', checked: !!sem.result, 'aria-label': 'Result declared', on: { change: e => { sem.result = e.target.checked; save(); } } });
  const entry = rows.map(({ s }) => el('tr', {}, el('td', { className: 'gr-name' }, subjectTag(sem, s.id, s.name)), el('td', { className: 'num' },
    el('select', { 'aria-label': `Final grade for ${s.name}`, on: { change: e => { s.grade = e.target.value === '' ? null : Number(e.target.value); save(); } } },
      el('option', { value: '', textContent: '—' }), ...scale.map(g => el('option', { value: String(g.gp), selected: s.grade === g.gp, textContent: `${g.grade} (${g.gp})` }))))));
  const resultPanel = panel('Enter official grades', null,
    el('div', { className: 'gr-result' }, el('label', { className: 'gr-check' }, done, ' Result declared'),
      sem.result && el('span', { className: 'pill pos', textContent: 'Result declared — official grades only' })),
    table([['Subject'], ['Final grade', 1]], entry));

  root.append(el('div', { className: 'stack gr' }, targetPanel, semPanel, needPanel, el('div', { className: 'cols even' }, rulesPanel, resultPanel)));
}
