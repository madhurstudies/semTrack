// semTrack core: pure data logic shared by the browser and Node (tests, sandbox). No DOM, no storage, no clock:
// every function that depends on "today" takes it as an ISO date argument.

// ---------- dates: always local 'YYYY-MM-DD' strings ----------
const DAY = 864e5;
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayISO = (now = new Date()) => iso(now);
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY); // b - a, DST-safe via rounding
export const weekday = s => parse(s).getDay() || 7; // 1 = Mon … 7 = Sun
export const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s;
export const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; // DAYS[weekday - 1]

let counter = 0;
export const uid = () => globalThis.crypto?.randomUUID?.().slice(0, 8) ?? `id${Date.now().toString(36)}${(counter++).toString(36)}`;

// ---------- data model ----------
// Default: SIU-style 10-point scale. Editable on the home screen. Sorted by min, descending.
export const DEFAULT_SCALE = [
  { grade: 'O', min: 80, gp: 10 }, { grade: 'A+', min: 70, gp: 9 }, { grade: 'A', min: 60, gp: 8 },
  { grade: 'B+', min: 55, gp: 7 }, { grade: 'B', min: 50, gp: 6 }, { grade: 'C', min: 45, gp: 5 },
  { grade: 'P', min: 40, gp: 4 }, { grade: 'F', min: 0, gp: 0 },
];
export const KINDS = ['Lecture', 'Lab', 'Tutorial'];
export const STATUSES = ['present', 'absent', 'cancelled'];

export const newSemester = (n, extra = {}) => ({
  id: String(n), name: `Semester ${n}`, start: '', end: '', threshold: 75, result: false, versions: [],
  subjects: [], slots: [], attendance: [], assignments: [], tests: [], ...extra,
});
export const seed = () => ({ version: 2, semesters: [4, 5, 6].map(n => newSemester(n)), past: [], scale: DEFAULT_SCALE.map(g => ({ ...g })), target: null, seeded: false });

const num = (v, fb, min = -Infinity, max = Infinity) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb; };
const str = (v, fb = '') => (typeof v === 'string' ? v : fb);
const arr = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const date0 = v => (isDate(v) ? v : '');
const dateOrNull = v => (isDate(v) ? v : null);

// Accepts anything (v1 data, a hand-edited backup, garbage) and returns a valid v2 object. Idempotent.
export function normalize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.semesters)) return seed();
  const semesters = arr(raw.semesters).map(s => {
    const subjects = arr(s.subjects).map(x => ({
      id: str(x.id) || uid(), name: str(x.name, 'Subject').trim() || 'Subject', code: str(x.code).trim(),
      credits: num(x.credits, 0, 0, 40), grade: x.grade == null || x.grade === '' ? null : num(x.grade, null, 0, 10),
      ca: num(x.ca, 40, 0, 100), // continuous-assessment share of the final mark, %; the rest is the end-semester exam
    }));
    const ids = new Set(subjects.map(x => x.id));
    const versions = [...new Set((Array.isArray(s.versions) ? s.versions : []).filter(isDate))].sort();
    return {
      id: str(String(s.id ?? '')) || uid(), name: str(s.name, 'Semester').trim() || 'Semester',
      start: date0(s.start), end: date0(s.end), threshold: num(s.threshold, 75, 1, 99), result: s.result === true,
      versions, // dates a changed timetable starts from; slots with from: null belong to the first timetable
      subjects,
      slots: arr(s.slots).filter(x => ids.has(x.subjectId) && (x.from == null || versions.includes(x.from))).map(x => ({
        id: str(x.id) || uid(), subjectId: x.subjectId, day: num(x.day, 1, 1, 7) | 0,
        start: isTime(x.start) ? x.start : '09:00', end: isTime(x.end) ? x.end : '10:00',
        kind: KINDS.includes(x.kind) ? x.kind : 'Lecture', points: num(x.points, 1, 1, 10) | 0, from: x.from ?? null,
      })),
      // records keep their own subject/time/points so later timetable edits never rewrite history
      attendance: arr(s.attendance).filter(x => isDate(x.date) && STATUSES.includes(x.status) && ids.has(x.subjectId)).map(x => ({
        id: str(x.id) || uid(), date: x.date, slotId: str(x.slotId) || null, subjectId: x.subjectId,
        start: isTime(x.start) ? x.start : '', end: isTime(x.end) ? x.end : '',
        kind: KINDS.includes(x.kind) ? x.kind : 'Lecture', points: num(x.points, 1, 1, 10) | 0, status: x.status,
      })),
      assignments: arr(s.assignments).filter(x => ids.has(x.subjectId) && isDate(x.added)).map(x => ({
        id: str(x.id) || uid(), subjectId: x.subjectId, title: str(x.title, 'Assignment').trim() || 'Assignment',
        added: x.added, due: dateOrNull(x.due), done: dateOrNull(x.done), notes: str(x.notes), flag: x.flag === true,
      })),
      tests: arr(s.tests).filter(x => ids.has(x.subjectId)).map(x => ({
        id: str(x.id) || uid(), subjectId: x.subjectId, name: str(x.name, 'Test').trim() || 'Test',
        date: dateOrNull(x.date), max: num(x.max, 0, 0), score: num(x.score, 0, 0),
        outOf: x.outOf == null || x.outOf === '' ? null : num(x.outOf, null, 0), // "20 marks, counts as 10"; null = max
      })).filter(t => t.max > 0),
    };
  });
  const scale = arr(raw.scale).map(g => ({ grade: str(g.grade).trim(), min: num(g.min, NaN, 0, 100), gp: num(g.gp, NaN, 0, 10) }))
    .filter(g => g.grade && Number.isFinite(g.min) && Number.isFinite(g.gp)).sort((a, b) => b.min - a.min);
  return {
    version: 2, semesters,
    past: arr(raw.past).map(p => ({ id: str(p.id) || uid(), name: str(p.name, 'Semester').trim() || 'Semester', sgpa: num(p.sgpa, 0, 0, 10), credits: num(p.credits, 0, 0, 200) })),
    scale: scale.length && scale.at(-1).min === 0 ? scale : DEFAULT_SCALE.map(g => ({ ...g })),
    target: raw.target == null || raw.target === '' ? null : num(raw.target, null, 0, 10), // target CGPA
    seeded: raw.seeded === true, // syllabus subjects added once (syllabus.js)
  };
}

export const subjectOf = (sem, id) => sem.subjects.find(s => s.id === id);
// Deleting a subject removes everything that belongs to it.
export function removeSubject(sem, id) {
  sem.subjects = sem.subjects.filter(s => s.id !== id);
  for (const k of ['slots', 'attendance', 'assignments', 'tests']) sem[k] = sem[k].filter(x => x.subjectId !== id);
}

// ---------- semester progress ----------
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function progress(sem, today) {
  if (!sem.start || !sem.end) return null;
  const total = daysBetween(sem.start, sem.end) + 1, weeks = Math.ceil(total / 7);
  if (today < sem.start) return { label: 'Upcoming', note: `Starts in ${plural(daysBetween(today, sem.start), 'day')}`, pct: 0, weeks, week: 0 };
  if (today > sem.end) return { label: 'Ended', note: 'Ended', pct: 100, weeks, week: weeks };
  const day = daysBetween(sem.start, today) + 1, week = Math.ceil(day / 7);
  return { label: 'Ongoing', note: `Week ${week} of ${weeks} · ${plural(total - day, 'day')} left`, pct: day / total * 100, weeks, week };
}
export const inSemester = (sem, d) => !!sem.start && !!sem.end && d >= sem.start && d <= sem.end;

// ---------- timetable and attendance ----------
const byTime = (a, b) => (a.start || '').localeCompare(b.start || '');
// Timetable versions: null (the first one) plus each date in sem.versions. A date uses the latest version started on
// or before it, and only that version's slots.
export const versionAt = (sem, d) => (sem.versions ?? []).filter(v => v <= d).at(-1) ?? null;
export const slotsOf = (sem, from) => sem.slots.filter(s => (s.from ?? null) === from);
export const slotsOn = (sem, d) => {
  if (!inSemester(sem, d)) return [];
  const v = versionAt(sem, d), wd = weekday(d);
  return sem.slots.filter(s => (s.from ?? null) === v && s.day === wd).sort(byTime);
};
// Start a new timetable on `date`, copied from the one in force that day. Returns false if one already starts then.
export function splitTimetable(sem, date) {
  sem.versions ??= [];
  if (!isDate(date) || sem.versions.includes(date)) return false;
  const base = versionAt(sem, date);
  sem.slots.push(...slotsOf(sem, base).map(s => ({ ...s, id: uid(), from: date })));
  sem.versions = [...sem.versions, date].sort();
  return true;
}
// Drop a changed timetable; the previous one runs on in its place. Marked classes keep their own snapshot.
export function removeVersion(sem, date) {
  sem.versions = (sem.versions ?? []).filter(v => v !== date);
  sem.slots = sem.slots.filter(s => s.from !== date);
}

// One row per class on date d: timetable slots (with their record, if marked) plus extra classes and records whose slot
// was since deleted. `key` is stable for the UI: the slot id, or the record id for extras.
export function sessionsOn(sem, d) {
  const recs = sem.attendance.filter(r => r.date === d);
  const slots = slotsOn(sem, d);
  const slotIds = new Set(slots.map(s => s.id));
  const rows = slots.map(s => {
    const r = recs.find(x => x.slotId === s.id);
    const src = r ?? s; // a marked class shows its snapshot, so editing the slot later never rewrites history
    return { key: s.id, slotId: s.id, record: r ?? null, subjectId: src.subjectId, start: src.start, end: src.end, kind: src.kind,
      points: src.points, status: r ? r.status : null, extra: false };
  });
  for (const r of recs) if (!r.slotId || !slotIds.has(r.slotId))
    rows.push({ key: r.id, slotId: r.slotId, record: r, subjectId: r.subjectId, start: r.start, end: r.end, kind: r.kind, points: r.points, status: r.status, extra: !r.slotId });
  return rows.sort(byTime);
}

// Upsert one class's mark. For a timetable class pass slotId (one record per date+slot); for an extra class pass id or
// nothing (a new record). status null deletes the record. Returns the record (or null).
export function setAttendance(sem, { id, date, slotId = null, subjectId, start = '', end = '', kind = 'Lecture', points = 1, status }) {
  const i = sem.attendance.findIndex(r => (id ? r.id === id : slotId && r.slotId === slotId && r.date === date));
  if (status == null) { if (i >= 0) sem.attendance.splice(i, 1); return null; }
  if (!STATUSES.includes(status)) throw new Error(`bad status ${status}`);
  const prev = i >= 0 ? sem.attendance[i] : null;
  const rec = { id: prev?.id ?? id ?? uid(), date, slotId, subjectId, start, end, kind, points: Math.max(1, points | 0), status };
  if (prev) sem.attendance[i] = rec; else sem.attendance.push(rec);
  return rec;
}

// Mark the classes on d with one status. "cancelled" (no classes today) overrides every mark; any other status only
// fills classes not marked yet, so "mark all present" never flips a class you marked absent. Keeps existing points.
export function markDay(sem, d, status) {
  for (const s of sessionsOn(sem, d)) if (status === 'cancelled' || !s.record) setAttendance(sem, { id: s.record?.id, date: d, slotId: s.slotId, subjectId: s.subjectId, start: s.start, end: s.end, kind: s.kind, points: s.points, status });
}

// Timetable classes from the semester start up to and including `today` that have no record yet.
export function unmarked(sem, today) {
  if (!sem.start || !sem.end || today < sem.start) return [];
  const out = [], last = today < sem.end ? today : sem.end;
  for (let d = sem.start; d <= last; d = addDays(d, 1))
    for (const s of sessionsOn(sem, d)) if (!s.record) out.push({ date: d, ...s });
  return out;
}

// Points-based attendance. Cancelled classes don't count. subjectId null = whole semester. upTo (inclusive) optional.
export function attendanceStats(sem, subjectId = null, upTo = null) {
  let attended = 0, total = 0, present = 0, absent = 0, cancelled = 0;
  for (const r of sem.attendance) {
    if (subjectId && r.subjectId !== subjectId) continue;
    if (upTo && r.date > upTo) continue;
    if (r.status === 'cancelled') { cancelled++; continue; }
    total += r.points;
    if (r.status === 'present') { attended += r.points; present++; } else absent++;
  }
  return { attended, total, pct: total ? attended / total * 100 : null, present, absent, cancelled };
}

// How many points you can still miss and stay at/above threshold%, or must attend in a row to get back to it.
export function bunk(attended, total, threshold) {
  const t = threshold;
  if (100 * attended >= t * total) return { canSkip: Math.floor((100 * attended - t * total) / t + 1e-9), needed: 0 };
  return { canSkip: 0, needed: Math.ceil((t * total - 100 * attended) / (100 - t) - 1e-9) };
}

// Timetable points still open: every class in the semester (past, today or future) that has no record yet, for one
// subject or all. Marked classes are in attendanceStats; unmarked past classes can still be marked either way.
export function remainingPoints(sem, subjectId) {
  if (!sem.start || !sem.end) return 0;
  const marked = new Set(sem.attendance.filter(r => r.slotId).map(r => `${r.date}|${r.slotId}`));
  let pts = 0;
  for (let d = sem.start; d <= sem.end; d = addDays(d, 1))
    for (const s of slotsOn(sem, d)) if ((!subjectId || s.subjectId === subjectId) && !marked.has(`${d}|${s.id}`)) pts += s.points;
  return pts;
}

// Best and worst attendance % reachable by the end if every open (unmarked) class is attended / missed.
export function outlook(sem, subjectId) {
  const { attended, total } = attendanceStats(sem, subjectId);
  const rest = remainingPoints(sem, subjectId);
  const all = total + rest;
  return { remaining: rest, best: all ? (attended + rest) / all * 100 : null, worst: all ? attended / all * 100 : null };
}

// Cumulative attendance % after each day that has a counted record: [{ date, pct }].
export function attendanceSeries(sem, subjectId = null) {
  const days = new Map();
  for (const r of sem.attendance) {
    if ((subjectId && r.subjectId !== subjectId) || r.status === 'cancelled') continue;
    const d = days.get(r.date) ?? { a: 0, t: 0 };
    d.t += r.points; if (r.status === 'present') d.a += r.points;
    days.set(r.date, d);
  }
  let a = 0, t = 0;
  return [...days].sort(([x], [y]) => x.localeCompare(y)).map(([date, d]) => { a += d.a; t += d.t; return { date, pct: a / t * 100 }; });
}

// ---------- assignments ----------
// Days since it was added; for a done one, the days it took.
export const age = (a, today) => daysBetween(a.added, a.done ?? today);
export function assignmentStats(sem, today, subjectId = null) {
  const list = sem.assignments.filter(a => !subjectId || a.subjectId === subjectId);
  const open = list.filter(a => !a.done), done = list.filter(a => a.done);
  return {
    open: open.length, done: done.length,
    overdue: open.filter(a => a.due && a.due < today).length,
    avgDays: done.length ? done.reduce((n, a) => n + age(a, today), 0) / done.length : null,
    oldest: open.length ? Math.max(...open.map(a => age(a, today))) : null,
  };
}

// ---------- tests and grades ----------
export function testStats(sem, subjectId) {
  const list = sem.tests.filter(t => t.subjectId === subjectId);
  // a test "out of 20, counts as 10" contributes score/20*10 of 10
  const score = list.reduce((n, t) => n + t.score / t.max * (t.outOf ?? t.max), 0), max = list.reduce((n, t) => n + (t.outOf ?? t.max), 0);
  return { count: list.length, score, max, pct: max ? score / max * 100 : null };
}

export const gradeFor = (pct, scale = DEFAULT_SCALE) => scale.find(g => pct >= g.min) ?? scale.at(-1);
export const gradeByGp = (gp, scale = DEFAULT_SCALE) => scale.find(g => g.gp === gp) ?? null;

// Final grade if entered, else an estimate from test marks, else null.
export function subjectGrade(sem, subject, scale = DEFAULT_SCALE) {
  if (subject.grade != null) return { gp: subject.grade, grade: gradeByGp(subject.grade, scale)?.grade ?? String(subject.grade), estimated: false };
  if (sem.result) return null; // result declared: only official grades count
  const { pct } = testStats(sem, subject.id);
  if (pct == null) return null;
  const g = gradeFor(pct, scale);
  return { gp: g.gp, grade: g.grade, estimated: true };
}

// SGPA over subjects that have credits and a (final or estimated) grade.
export function sgpa(sem, scale = DEFAULT_SCALE) {
  let pts = 0, credits = 0, estimated = false;
  for (const s of sem.subjects) {
    if (!(s.credits > 0)) continue;
    const g = subjectGrade(sem, s, scale);
    if (!g) continue;
    pts += g.gp * s.credits; credits += s.credits; estimated ||= g.estimated;
  }
  return { sgpa: credits ? pts / credits : null, credits, estimated };
}

// CGPA = credit-weighted over earlier semesters (entered as SGPA + credits) and every tracked semester.
export function cgpa(data) {
  let pts = 0, credits = 0, estimated = false;
  for (const p of data.past) if (p.credits > 0) { pts += p.sgpa * p.credits; credits += p.credits; }
  for (const sem of data.semesters) {
    const s = sgpa(sem, data.scale);
    if (s.sgpa == null) continue;
    pts += s.sgpa * s.credits; credits += s.credits; estimated ||= s.estimated;
  }
  return { cgpa: credits ? pts / credits : null, credits, estimated };
}

// ---------- predictor and target planning ----------
// End-of-semester skip budget for one subject (or all): of the classes still open, how many points you can miss and
// still finish at >= target%, or that the target is out of reach.
export function skipBudget(sem, subjectId, target) {
  const { attended, total } = attendanceStats(sem, subjectId);
  const rest = remainingPoints(sem, subjectId), all = total + rest;
  if (!all) return { remaining: 0, canSkip: null, reachable: null };
  const k = Math.floor(attended + rest - target / 100 * all + 1e-9);
  return { remaining: rest, canSkip: Math.max(0, Math.min(rest, k)), reachable: k >= 0 };
}

// What average grade point the remaining credits need for the whole degree to end at `target` CGPA.
// programmeCredits: total credits of the degree (160 for SIT B.Tech CSE 2025-29).
export function targetPlan(data, target, programmeCredits = 160) {
  let earned = 0, done = 0;
  for (const p of data.past) if (p.credits > 0) { earned += p.sgpa * p.credits; done += p.credits; }
  for (const sem of data.semesters) if (sem.result) { const s = sgpa(sem, data.scale); if (s.sgpa != null) { earned += s.sgpa * s.credits; done += s.credits; } }
  const left = Math.max(0, programmeCredits - done);
  const need = left ? (target * programmeCredits - earned) / left : null;
  return { earned, done, left, need, reachable: need == null ? (done ? earned / done >= target : null) : need <= 10 };
}
