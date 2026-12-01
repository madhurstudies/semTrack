import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/app/core.js';
import { simulate, mulberry32, invariants } from '../public/app/sim.js';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const START = '2027-01-04', END = '2027-05-15';
const at = (seed, today) => simulate({ seed, start: START, end: END, today });

test('mulberry32 and simulate are deterministic', () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 50; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
  assert.deepEqual(at(7, '2027-03-10'), at(7, '2027-03-10'));
  assert.notDeepEqual(at(7, '2027-03-10'), at(8, '2027-03-10'));
  const early = s => s.attendance.filter(r => r.date < '2027-02-20');
  assert.deepEqual(early(at(5, '2027-03-01')), early(at(5, '2027-04-10')), 'moving today forward keeps history');
});

test('invariants over many seeds and dates', () => {
  for (const seed of SEEDS) for (const today of ['2027-01-01', '2027-01-04', '2027-02-17', '2027-04-02', '2027-06-30']) {
    const sem = at(seed, today);
    assert.deepEqual(invariants(sem, today), [], `seed ${seed} on ${today}`);
    assert.deepEqual(C.normalize({ semesters: [sem] }).semesters[0], sem, 'normalize is a no-op');
    if (today > START && today <= END) assert.ok(C.unmarked(sem, today).length > 0, 'last school days are left unmarked');
  }
});

test('invariants catch a broken semester', () => {
  const sem = at(1, '2027-03-01');
  sem.attendance.push({ ...sem.attendance[0] });
  sem.tests[0].score = sem.tests[0].max + 1;
  const bad = invariants(sem, '2027-03-01');
  assert.equal(bad.length, 2);
  assert.match(bad.join('\n'), /duplicate record/);
  assert.match(bad.join('\n'), /test x1/);
});

test('before the semester nothing is recorded; mid-semester everything is populated', () => {
  const pre = at(3, '2026-12-01');
  assert.equal(pre.attendance.length + pre.assignments.length + pre.tests.length, 0);
  const mid = at(3, '2027-03-20');
  assert.ok(mid.attendance.length > 100 && mid.assignments.length > 5);
  assert.equal(mid.tests.length, 12); // CA1 + CA2 for six subjects
  assert.ok(mid.attendance.some(r => r.status === 'cancelled') && mid.attendance.some(r => r.status === 'absent'));
});
