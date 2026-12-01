// Deterministic demo-semester generator for the sandbox, the sim CLI and tests. Pure: no DOM, no clock, no core.uid.
import { addDays, daysBetween, weekday, newSemester, slotsOn, normalize, inSemester, attendanceStats, bunk, outlook, unmarked, cgpa, DEFAULT_SCALE } from './core.js';

// Small seeded PRNG (returns floats in [0, 1)). Same seed → same sequence.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// SIT Pune CS semester 4 style. [id, name, code, credits, assignment title]
const SUBJECTS = [
  ['s1', 'Design and Analysis of Algorithms', 'CS401', 4, 'Problem set'],
  ['s2', 'Computer Networks', 'CS402', 4, 'Subnetting worksheet'],
  ['s3', 'Database Management Systems', 'CS403', 3, 'SQL exercise'],
  ['s4', 'Theory of Computation', 'CS404', 3, 'Automata exercise'],
  ['s5', 'Software Engineering', 'CS405', 2, 'SRS draft'],
  ['s6', 'DBMS Lab', 'CS406', 2, 'Lab record'],
];
// Mon–Fri: [day, subjectId, start, end, kind]. Labs are 2 hours and 2 points.
const WEEK = [
  [1, 's1', '08:45', '09:45'], [1, 's2', '09:45', '10:45'], [1, 's3', '11:00', '12:00'], [1, 's4', '12:00', '13:00'], [1, 's6', '13:45', '15:45', 'Lab'],
  [2, 's4', '08:45', '09:45'], [2, 's1', '09:45', '10:45'], [2, 's5', '11:00', '12:00'], [2, 's2', '12:00', '13:00'], [2, 's1', '13:45', '14:45', 'Tutorial'],
  [3, 's3', '08:45', '09:45'], [3, 's2', '09:45', '10:45'], [3, 's1', '11:00', '12:00'], [3, 's5', '12:00', '13:00'], [3, 's2', '14:30', '16:30', 'Lab'],
  [4, 's4', '08:45', '09:45'], [4, 's3', '09:45', '10:45'], [4, 's1', '11:00', '12:00'], [4, 's2', '12:00', '13:00'], [4, 's6', '13:45', '15:45', 'Lab'],
  [5, 's5', '08:45', '09:45'], [5, 's4', '09:45', '10:45'], [5, 's3', '11:00', '12:00'], [5, 's4', '12:00', '13:00', 'Tutorial'], [5, 's5', '15:30', '16:30'],
];

export function simulate({ seed = 1, start = '2027-01-04', end = '2027-05-15', today = start, attendRate = 0.85, id = '4', name = 'Semester 4' } = {}) {
  // one stream per day / subject, so moving `today` forward only extends the history, never rewrites it
  let rnd;
  const stream = k => { rnd = mulberry32(Math.imul(seed, 0x9e3779b1) ^ k); }, int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const sem = newSemester(id, { name, start, end });
  sem.subjects = SUBJECTS.map(([id, name, code, credits]) => ({ id, name, code, credits, grade: null, ca: 40, archived: false, color: null }));
  // timetable layer: periods from the distinct times in WEEK, one cell per class
  const times = [...new Set(WEEK.map(w => `${w[2]}-${w[3]}`))].sort();
  sem.timetables = [{ id: 'tt-1', from: null, periods: times.map((t, i) => ({ id: `p${i + 1}`, start: t.slice(0, 5), end: t.slice(6) })),
    cells: WEEK.map(([day, subjectId, start, end, kind = 'Lecture'], i) => ({ id: `t${i + 1}`, day, period: `p${times.indexOf(`${start}-${end}`) + 1}`,
      span: 1, type: 'class', subjectId, kind, points: kind === 'Lab' ? 2 : 1 }))
 }];

  // school days (have classes) from start up to today, inclusive
  const days = [];
  for (let d = start; d <= today && d <= end; d = addDays(d, 1)) if (weekday(d) <= 5) days.push(d);
  const past = days.filter(d => d < today);
  stream(-1 - daysBetween(start, today));
  const skip = new Set(past.slice(-int(1, 3))); // the last 1-3 school days before today stay unmarked
  const markToday = rnd() < 0.4;

  let n = 0, h = 0;
  const counts = {};
  for (const d of days) {
    stream(daysBetween(start, d));
    const slots = slotsOn(sem, d);
    const holiday = rnd() < 0.04, sick = rnd() < 0.04;
    if (!skip.has(d) && (d < today || markToday))
      for (const s of slots) {
        const r = rnd();
        const status = holiday || r < 0.02 ? 'cancelled' : !sick && r < 0.02 + attendRate ? 'present' : 'absent';
        sem.attendance.push({ id: `a${++n}`, date: d, slotId: s.id, subjectId: s.subjectId, start: s.start, end: s.end, kind: s.kind, points: s.points, status });
      }
    // ~30% of class days end with a new assignment for one of that day's subjects
    if (!holiday && rnd() < 0.3) {
      const sub = slots[int(0, slots.length - 1)].subjectId;
      counts[sub] = (counts[sub] ?? 0) + 1;
      const due = rnd() < 0.6 ? addDays(d, int(3, 14)) : null;
      const doneOn = addDays(d, int(1, 10));
      sem.assignments.push({ id: `h${++h}`, subjectId: sub, title: `${SUBJECTS.find(x => x[0] === sub)[4]} ${counts[sub]}`,
        added: d, due, done: rnd() < 0.7 && doneOn <= today ? doneOn : null, notes: '', flag: false });
    }
  }

  // CA1 in week 4 (out of 20), CA2 in week 9 (out of 30), only once they have happened
  let x = 0;
  sem.subjects.forEach((s, i) => {
    stream(1e6 + i);
    const skill = 0.55 + rnd() * 0.35;
    for (const [tname, offset, max] of [['CA1', 21, 20], ['CA2', 56, 30]]) {
      const date = addDays(start, offset + (i % 5));
      if (date > today || date > end) continue;
      const score = Math.round(max * Math.min(1, Math.max(0, skill + (rnd() - 0.5) * 0.2)));
      sem.tests.push({ id: `x${++x}`, subjectId: s.id, name: tname, date, max, score, outOf: null });
    }
  });
  return sem;
}

// Every rule a simulated (or any) semester must satisfy on `today`. Returns a list of violations; empty = fine.
export function invariants(sem, today) {
  const bad = [], ok = (c, msg) => c || bad.push(msg);
  const data = { version: 2, semesters: [sem], past: [], scale: DEFAULT_SCALE.map(g => ({ ...g })), target: null, seeded: false };
  ok(JSON.stringify(normalize(data)) === JSON.stringify(data), 'normalize changes the semester');
  const ids = new Set(sem.subjects.map(s => s.id)), keys = new Set();
  for (const r of sem.attendance) {
    ok(ids.has(r.subjectId), `record ${r.id} has unknown subject`);
    ok(r.date <= today && inSemester(sem, r.date), `record ${r.id} dated ${r.date}`);
    ok(!keys.has(`${r.date}|${r.slotId}`), `duplicate record ${r.date} ${r.slotId}`); keys.add(`${r.date}|${r.slotId}`);
  }
  for (const a of sem.assignments) ok(ids.has(a.subjectId) && a.added <= today && (!a.done || (a.done >= a.added && a.done <= today)), `assignment ${a.id}`);
  for (const t of sem.tests) ok(ids.has(t.subjectId) && t.score >= 0 && t.score <= t.max && (!t.date || t.date <= today), `test ${t.id}`);
  for (const sub of [null, ...ids]) {
    const st = attendanceStats(sem, sub), b = bunk(st.attended, st.total, sem.threshold), o = outlook(sem, sub);
    ok(st.attended <= st.total && (st.pct == null || (st.pct >= 0 && st.pct <= 100)), `stats ${sub}`);
    ok(b.canSkip === 0 || b.needed === 0, `bunk ${sub}`);
    ok(!st.total || (b.needed > 0) === (st.pct < sem.threshold), `bunk vs threshold ${sub}`);
    ok(o.best == null || (o.worst >= 0 && o.worst <= o.best && o.best <= 100), `outlook ${sub}`);
  }
  ok(unmarked(sem, today).every(u => u.date <= today), 'unmarked class in the future');
  const cg = cgpa(data).cgpa;
  ok(cg == null || (cg >= 0 && cg <= 10), `cgpa ${cg}`);
  return bad;
}
