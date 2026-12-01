// Walks a simulated semester day by day, prints a weekly report and checks invariants every day.
// npm run sim -- --days 90 --seed 7 [--start 2027-01-04]. Exits 1 on the first violation.
import { parseArgs } from 'node:util';
import { addDays, isDate, attendanceStats, assignmentStats, sgpa } from '../public/app/core.js';
import { simulate, invariants } from '../public/app/sim.js';

const { values: o } = parseArgs({ options: { days: { type: 'string', default: '120' }, seed: { type: 'string', default: '1' }, start: { type: 'string', default: '2027-01-04' } } });
const days = Number(o.days), seed = Number(o.seed), start = o.start;
if (!(days > 0) || !Number.isInteger(seed) || !isDate(start)) { console.error('usage: --days N --seed S --start YYYY-MM-DD'); process.exit(2); }
const end = addDays(start, 131); // 19 weeks: 2027-01-04 → 2027-05-15

const cols = [['Week', 4], ['Date', 10], ['Attendance', 10], ['Below threshold', 22], ['Open', 4], ['Overdue', 7], ['Est. SGPA', 9]];
const row = vals => console.log(vals.map((v, i) => (i === 3 ? String(v).padEnd(cols[i][1]) : String(v).padStart(cols[i][1]))).join('  '));
console.log(`seed ${seed} · ${start} → ${end} · ${days} days`);
row(cols.map(c => c[0]));

for (let i = 0; i < days; i++) {
  const today = addDays(start, i), sem = simulate({ seed, start, end, today });
  const bad = invariants(sem, today);
  if (bad.length) { console.error(`invariant violated on ${today}:\n  ${bad.join('\n  ')}`); process.exit(1); }
  if (i % 7 !== 6 && i !== days - 1) continue;
  const att = attendanceStats(sem).pct, as = assignmentStats(sem, today), g = sgpa(sem).sgpa;
  const below = sem.subjects.filter(s => (attendanceStats(sem, s.id).pct ?? 100) < sem.threshold).map(s => s.code);
  row([Math.floor(i / 7) + 1, today, att == null ? '—' : `${att.toFixed(1)}%`, below.join(' ') || '—', as.open, as.overdue, g == null ? '—' : g.toFixed(2)]);
}
console.log(`ok: invariants held on all ${days} days`);
