import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/app/core.js';

const sem = () => {
  const s = C.newSemester(4, { start: '2027-01-04', end: '2027-01-31' }); // Mon 4 Jan … Sun 31 Jan: 4 weeks
  s.subjects = [{ id: 'ds', name: 'DS', code: '', credits: 4, grade: null }, { id: 'cn', name: 'CN', code: '', credits: 3, grade: null }];
  s.slots = [
    { id: 'm1', subjectId: 'ds', day: 1, start: '09:00', end: '10:00', kind: 'Lecture', points: 1 },
    { id: 'm2', subjectId: 'cn', day: 1, start: '11:00', end: '13:00', kind: 'Lab', points: 2 },
    { id: 'w1', subjectId: 'ds', day: 3, start: '08:00', end: '09:00', kind: 'Lecture', points: 1 },
  ];
  return s;
};

test('dates', () => {
  assert.equal(C.weekday('2027-01-04'), 1);
  assert.equal(C.weekday('2027-01-10'), 7);
  assert.equal(C.addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(C.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(C.daysBetween('2027-01-04', '2027-03-29'), 84); // spans no DST in IN, but rounding guards other TZs
  assert.equal(C.isDate('2027-02-30'), false);
  assert.equal(C.isTime('24:00'), false);
});

test('normalize migrates v1 and is idempotent', () => {
  const v1 = { semesters: [{ id: '4', name: 'Semester 4', start: '2027-01-04', end: '2027-06-01' }] };
  const d = C.normalize(v1);
  assert.equal(d.version, 2);
  assert.deepEqual(d.semesters[0].subjects, []);
  assert.equal(d.semesters[0].threshold, 75);
  assert.equal(d.semesters[0].start, '2027-01-04');
  assert.deepEqual(C.normalize(structuredClone(d)), d);
  assert.deepEqual(C.normalize(null).semesters.map(s => s.id), ['4', '5', '6']);
  assert.equal(C.normalize({ semesters: 'x' }).semesters.length, 3);
});

test('normalize drops orphans and bad values', () => {
  const d = C.normalize({ semesters: [{ id: '4', subjects: [{ id: 'a', name: 'A', credits: '4' }],
    slots: [{ id: 's', subjectId: 'gone', day: 1 }], attendance: [{ date: '2027-01-04', subjectId: 'a', status: 'maybe' }],
    tests: [{ subjectId: 'a', name: 'T', score: 5, max: 0 }], assignments: [{ subjectId: 'a', title: 'x', added: 'nope' }] }] });
  const s = d.semesters[0];
  assert.equal(s.subjects[0].credits, 4);
  assert.equal(s.slots.length + s.attendance.length + s.tests.length + s.assignments.length, 0);
});

test('progress', () => {
  const s = sem();
  assert.equal(C.progress(s, '2027-01-01').label, 'Upcoming');
  assert.equal(C.progress(s, '2027-01-04').week, 1);
  assert.equal(C.progress(s, '2027-01-11').week, 2);
  assert.equal(C.progress(s, '2027-02-01').label, 'Ended');
  assert.equal(C.progress(C.newSemester(5), '2027-01-01'), null);
});

test('sessions, marking and unmarked', () => {
  const s = sem();
  assert.deepEqual(C.sessionsOn(s, '2027-01-04').map(x => x.key), ['m1', 'm2']);
  assert.equal(C.sessionsOn(s, '2027-01-05').length, 0);
  assert.equal(C.sessionsOn(s, '2027-02-01').length, 0, 'outside the semester');
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', points: 1, status: 'present' });
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', points: 1, status: 'absent' }); // upsert, not dup
  assert.equal(s.attendance.length, 1);
  const extra = C.setAttendance(s, { date: '2027-01-04', subjectId: 'ds', start: '15:00', points: 2, status: 'present' });
  assert.equal(C.sessionsOn(s, '2027-01-04').length, 3);
  assert.equal(C.sessionsOn(s, '2027-01-04').find(x => x.key === extra.id).extra, true);
  assert.deepEqual(C.unmarked(s, '2027-01-06').map(u => `${u.date}/${u.key}`), ['2027-01-04/m2', '2027-01-06/w1']);
  C.setAttendance(s, { id: extra.id, status: null });
  assert.equal(s.attendance.length, 1);
  C.markDay(s, '2027-01-04', 'cancelled');
  assert.deepEqual(s.attendance.map(r => r.status), ['cancelled', 'cancelled']);
  // deleting a slot keeps its history visible
  C.setAttendance(s, { date: '2027-01-06', slotId: 'w1', subjectId: 'ds', start: '08:00', points: 1, status: 'present' });
  s.slots = s.slots.filter(x => x.id !== 'w1');
  assert.equal(C.sessionsOn(s, '2027-01-06').length, 1);
  assert.equal(C.attendanceStats(s, 'ds').attended, 1);
});

test('attendance stats count points and skip cancelled', () => {
  const s = sem();
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', points: 1, status: 'present' });
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm2', subjectId: 'cn', points: 2, status: 'absent' });
  C.setAttendance(s, { date: '2027-01-06', slotId: 'w1', subjectId: 'ds', points: 1, status: 'cancelled' });
  assert.deepEqual(C.attendanceStats(s), { attended: 1, total: 3, pct: 1 / 3 * 100, present: 1, absent: 1, cancelled: 1 });
  assert.equal(C.attendanceStats(s, 'cn').pct, 0);
  assert.equal(C.attendanceStats(s, 'ds', '2027-01-03').pct, null);
  assert.deepEqual(C.attendanceSeries(s).map(p => Math.round(p.pct)), [33]);
});

test('bunk matches brute force', () => {
  const ok = (a, t, th) => t === 0 || 100 * a >= th * t;
  for (const th of [50, 60, 75, 80, 85])
    for (let t = 0; t <= 40; t++)
      for (let a = 0; a <= t; a++) {
        const { canSkip, needed } = C.bunk(a, t, th);
        let k = 0; while (ok(a, t + k + 1, th)) k++;
        let n = 0; while (!ok(a + n, t + n, th)) n++;
        assert.equal(canSkip, ok(a, t, th) ? k : 0, `skip a=${a} t=${t} th=${th}`);
        assert.equal(needed, n, `need a=${a} t=${t} th=${th}`);
      }
});

test('remaining points and outlook', () => {
  const s = sem();
  // Mondays 4,11,18,25 (3 pts each) + Wednesdays 6,13,20,27 (1 pt) = 16
  assert.equal(C.remainingPoints(s, null), 16);
  assert.equal(C.remainingPoints(s, 'cn'), 8);
  C.setAttendance(s, { date: '2027-01-25', slotId: 'm2', subjectId: 'cn', points: 2, status: 'present' });
  assert.equal(C.remainingPoints(s, 'cn'), 6, 'marked classes are not open any more');
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', points: 1, status: 'absent' });
  const o = C.outlook(s, 'ds');
  assert.equal(o.remaining, 7);
  assert.equal(o.best, 7 / 8 * 100);
  assert.equal(o.worst, 0);
  // a future class marked in advance is not counted twice
  C.setAttendance(s, { date: '2027-01-11', slotId: 'm1', subjectId: 'ds', points: 1, status: 'cancelled' });
  assert.equal(C.remainingPoints(s, 'ds'), 6);
});

test('assignments', () => {
  const s = sem();
  s.assignments = [
    { id: 'a', subjectId: 'ds', title: 'x', added: '2027-01-04', due: '2027-01-06', done: null },
    { id: 'b', subjectId: 'ds', title: 'y', added: '2027-01-04', due: null, done: '2027-01-07' },
    { id: 'c', subjectId: 'cn', title: 'z', added: '2027-01-08', due: null, done: '2027-01-08' },
  ];
  assert.equal(C.age(s.assignments[0], '2027-01-10'), 6);
  assert.equal(C.age(s.assignments[1], '2027-01-10'), 3);
  assert.deepEqual(C.assignmentStats(s, '2027-01-10'), { open: 1, done: 2, overdue: 1, avgDays: 1.5, oldest: 6 });
  assert.equal(C.assignmentStats(s, '2027-01-10', 'cn').oldest, null);
});

test('grades, sgpa, cgpa', () => {
  const s = sem();
  s.tests = [
    { id: 't1', subjectId: 'ds', name: 'CA1', date: null, score: 18, max: 20 }, // 90% → O 10
    { id: 't2', subjectId: 'cn', name: 'CA1', date: null, score: 13, max: 20 }, // 65% → A 8
  ];
  assert.equal(C.gradeFor(79.99).grade, 'A+');
  assert.equal(C.gradeFor(80).grade, 'O');
  assert.equal(C.gradeFor(-1).grade, 'F');
  assert.deepEqual(C.subjectGrade(s, s.subjects[0]), { gp: 10, grade: 'O', estimated: true });
  assert.equal(C.sgpa(s).sgpa, (10 * 4 + 8 * 3) / 7);
  s.subjects[1].grade = 9;
  assert.deepEqual(C.subjectGrade(s, s.subjects[1]), { gp: 9, grade: 'A+', estimated: false });
  const data = { semesters: [s, C.newSemester(5)], past: [{ id: 'p', name: 'Sem 3', sgpa: 8, credits: 21 }], scale: C.DEFAULT_SCALE };
  const r = C.cgpa(data);
  assert.equal(r.credits, 28);
  assert.equal(r.cgpa, (8 * 21 + 10 * 4 + 9 * 3) / 28);
  assert.equal(r.estimated, true);
  assert.equal(C.cgpa(C.seed()).cgpa, null);
  s.subjects[0].credits = 0; // zero-credit subjects never count
  assert.equal(C.sgpa(s).credits, 3);
});

test('removeSubject cascades', () => {
  const s = sem();
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', status: 'present' });
  C.removeSubject(s, 'ds');
  assert.deepEqual(s.slots.map(x => x.id), ['m2']);
  assert.equal(s.attendance.length, 0);
});

test('timetable edit does not rewrite a marked class', () => {
  const s = sem();
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', start: '09:00', end: '10:00', kind: 'Lecture', points: 1, status: 'present' });
  Object.assign(s.slots.find(x => x.id === 'm1'), { subjectId: 'cn', start: '14:00' });
  const row = C.sessionsOn(s, '2027-01-04').find(x => x.key === 'm1');
  assert.equal(row.subjectId, 'ds'); assert.equal(row.start, '09:00');
});

test('timetable versions', () => {
  const s = sem();
  assert.equal(C.splitTimetable(s, '2027-01-18'), true);
  assert.equal(C.splitTimetable(s, '2027-01-18'), false, 'one version per date');
  C.slotsOf(s, '2027-01-18').filter(x => x.day === 3).forEach(x => { x.day = 4; }); // Wed class moves to Thu from 18 Jan
  assert.equal(C.slotsOn(s, '2027-01-13').length, 1, 'Wed before the change');
  assert.equal(C.slotsOn(s, '2027-01-20').length, 0, 'Wed after the change');
  assert.equal(C.slotsOn(s, '2027-01-21').length, 1, 'Thu after the change');
  assert.equal(C.versionAt(s, '2027-01-17'), null);
  assert.deepEqual(C.normalize({ semesters: [s] }).semesters[0].versions, ['2027-01-18']);
  C.removeVersion(s, '2027-01-18');
  assert.equal(C.slotsOn(s, '2027-01-20').length, 1);
  assert.equal(s.slots.length, 3);
});

test('test weightage: score scaled to counts-as marks', () => {
  const s = sem();
  s.tests = [{ id: 'a', subjectId: 'ds', name: 'CA1', date: null, score: 15, max: 20, outOf: 10 }, { id: 'b', subjectId: 'ds', name: 'CA2', date: null, score: 30, max: 30, outOf: null }];
  const t = C.testStats(s, 'ds');
  assert.equal(t.max, 40); assert.equal(t.score, 7.5 + 30);
});

test('skip budget, result declared, target plan', () => {
  const s = sem(); // ds: 8 points scheduled
  C.setAttendance(s, { date: '2027-01-04', slotId: 'm1', subjectId: 'ds', points: 1, status: 'present' });
  assert.deepEqual(C.skipBudget(s, 'ds', 75), { remaining: 7, canSkip: 2, reachable: true }); // 1+7-6 = 2
  C.setAttendance(s, { date: '2027-01-06', slotId: 'w1', subjectId: 'ds', points: 1, status: 'absent' });
  C.setAttendance(s, { date: '2027-01-11', slotId: 'm1', subjectId: 'ds', points: 1, status: 'absent' });
  C.setAttendance(s, { date: '2027-01-13', slotId: 'w1', subjectId: 'ds', points: 1, status: 'absent' });
  assert.equal(C.skipBudget(s, 'ds', 75).reachable, false); // best 5/8
  s.tests = [{ id: 't', subjectId: 'ds', name: 'CA', date: null, score: 18, max: 20, outOf: null }];
  assert.equal(C.sgpa(s).sgpa, 10);
  s.result = true;
  assert.equal(C.sgpa(s).sgpa, null, 'estimates ignored once the result is declared');
  s.subjects[0].grade = 9;
  const data = { semesters: [s], past: [{ id: 'p', name: 'S3', sgpa: 8, credits: 20 }], scale: C.DEFAULT_SCALE, target: 8.5 };
  const p = C.targetPlan(data, 8.5, 160);
  assert.equal(p.done, 24); assert.equal(p.left, 136);
  assert.equal(p.need, (8.5 * 160 - (160 + 36)) / 136);
});
