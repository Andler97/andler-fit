#!/usr/bin/env node
// Checks the step rules (src/lib/steps-core.ts): node docs/steps/check.mjs (exit 1 on any failure). Runs on Sofia
// time so both DST changes of the app's first market are covered.
//
// 1. The week: the 7 days the iPhone keeps, oldest first, across month and year ends.
// 2. What Core Motion is asked for each day: local midnight to the next one (23 or 25 hours on a DST day), cut at
//    "now" for today, nothing for a day that hasn't started.
// 3. The goal stays on the stepper's grid and in range; counts are written "12,345".
// 4. The card's line under the count, the sheet's week numbers and the chart's scale.

process.env.TZ = 'Europe/Sofia';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const src = readFileSync(join(root, 'src/lib/steps-core.ts'), 'utf8');
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const S = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

let passed = 0;
const failures = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`✗ ${name}\n  ${e.message.split('\n').join('\n  ')}`);
  }
};

const HOUR = 3600 * 1000;
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('the week is the 6 days before today and today, oldest first', () => {
  assert.equal(S.STEP_DAYS, 7);
  assert.deepEqual(S.stepWeek('2026-12-20'), [
    '2026-12-14',
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
    '2026-12-18',
    '2026-12-19',
    '2026-12-20',
  ]);
  assert.deepEqual(S.stepWeek('2027-01-03'), [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]);
  assert.deepEqual(S.stepWeek('2028-03-02').slice(0, 3), ['2028-02-25', '2028-02-26', '2028-02-27']);
  assert.equal(S.stepWeek('2028-03-02')[4], '2028-02-29', 'leap day');
});

test('days with steps: today back to 6 days ago, never the future', () => {
  const today = '2026-12-20';
  assert.ok(S.hasStepDay(today, today));
  assert.ok(S.hasStepDay('2026-12-14', today));
  assert.ok(!S.hasStepDay('2026-12-13', today));
  assert.ok(!S.hasStepDay('2026-12-21', today));
  assert.ok(!S.hasStepDay('2025-12-20', today));
});

test('shiftDay keeps the calendar day across both DST changes', () => {
  assert.equal(S.shiftDay('2027-03-27', 1), '2027-03-28');
  assert.equal(S.shiftDay('2027-03-28', 1), '2027-03-29');
  assert.equal(S.shiftDay('2026-10-25', 1), '2026-10-26');
  assert.equal(S.shiftDay('2026-10-26', -1), '2026-10-25');
  assert.equal(S.shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(S.shiftDay('2027-01-01', -1), '2026-12-31');
});

test('a past day is asked from its local midnight to the next one', () => {
  const now = at(2026, 12, 20, 15, 30);
  const w = S.stepWindow('2026-12-18', now);
  assert.equal(w.start.getTime(), at(2026, 12, 18).getTime());
  assert.equal(w.end.getTime(), at(2026, 12, 19).getTime());
  assert.equal(w.end - w.start, 24 * HOUR);
});

test('today is asked up to now; a day that hasn’t started gets nothing', () => {
  const now = at(2026, 12, 20, 15, 30);
  const w = S.stepWindow('2026-12-20', now);
  assert.equal(w.start.getTime(), at(2026, 12, 20).getTime());
  assert.equal(w.end.getTime(), now.getTime());
  assert.equal(S.stepWindow('2026-12-21', now), null);
  // Just after midnight: the new day is a few minutes long, yesterday is whole.
  const early = at(2026, 12, 21, 0, 5);
  assert.equal(S.stepWindow('2026-12-21', early).end - S.stepWindow('2026-12-21', early).start, 5 * 60 * 1000);
  assert.equal(S.stepWindow('2026-12-20', early).end.getTime(), at(2026, 12, 21).getTime());
});

test('DST days are 23 and 25 hours long, and their neighbours whole days', () => {
  const later = at(2027, 4, 2, 12);
  const spring = S.stepWindow('2027-03-28', later);
  assert.equal(spring.end - spring.start, 23 * HOUR, 'spring forward');
  assert.equal(iso(spring.start), '2027-03-28');
  assert.equal(iso(spring.end), '2027-03-29');
  const autumn = S.stepWindow('2026-10-25', at(2026, 10, 30, 12));
  assert.equal(autumn.end - autumn.start, 25 * HOUR, 'fall back');
  const before = S.stepWindow('2027-03-27', later);
  assert.equal(before.end - before.start, 24 * HOUR);
  assert.equal(before.end.getTime(), spring.start.getTime(), 'days meet with no gap or overlap');
});

test('the week’s spans meet end to start, from 6 days ago to now', () => {
  for (const now of [at(2026, 12, 20, 0, 1), at(2026, 12, 20, 23, 59), at(2027, 3, 31, 9), at(2026, 10, 27, 18)]) {
    const today = iso(now);
    const spans = S.stepWeek(today).map((d) => S.stepWindow(d, now));
    assert.ok(spans.every(Boolean), today);
    for (let i = 1; i < spans.length; i++) assert.equal(spans[i].start.getTime(), spans[i - 1].end.getTime(), `${today} #${i}`);
    assert.equal(spans.at(-1).end.getTime(), now.getTime());
    // Core Motion keeps 7 days: the oldest span starts less than 7 days back (DST can add an hour at most).
    assert.ok(now - spans[0].start <= 7 * 24 * HOUR + HOUR, `${today}: starts ${(now - spans[0].start) / HOUR} h back`);
  }
});

test('the goal stays on the 500-step grid between 1,000 and 40,000', () => {
  assert.equal(S.STEP_GOAL.fallback, 10000);
  assert.equal(S.cleanGoal(10000), 10000);
  assert.equal(S.cleanGoal(7300), 7500);
  assert.equal(S.cleanGoal(7200), 7000);
  assert.equal(S.cleanGoal('12000'), 12000);
  assert.equal(S.cleanGoal(200), 1000);
  assert.equal(S.cleanGoal(999999), 40000);
  for (const bad of [null, undefined, NaN, Infinity, 'abc', '', {}, []]) {
    assert.equal(S.cleanGoal(bad), 10000, JSON.stringify(bad));
  }
});

test('counts are whole and grouped by thousands', () => {
  assert.equal(S.fmtSteps(0), '0');
  assert.equal(S.fmtSteps(999), '999');
  assert.equal(S.fmtSteps(1000), '1,000');
  assert.equal(S.fmtSteps(12345), '12,345');
  assert.equal(S.fmtSteps(1234567), '1,234,567');
  assert.equal(S.fmtSteps(8411.6), '8,412');
  assert.equal(S.fmtSteps(-5), '0');
  assert.equal(S.fmtSteps(NaN), '0');
});

test('the line under the count', () => {
  assert.deepEqual(S.stepStatus(8412, 10000, true), {
    progress: 0.8412,
    reached: false,
    left: 1588,
    text: '1,588 to your 10,000 goal',
  });
  assert.equal(S.stepStatus(8412, 10000, false).text, '84% of your 10,000 goal');
  assert.equal(S.stepStatus(9999, 10000, false).text, '99% of your 10,000 goal', 'never rounds up to 100%');
  assert.equal(S.stepStatus(0, 10000, false).text, '0% of your 10,000 goal');
  const done = S.stepStatus(10000, 10000, true);
  assert.equal(done.reached, true);
  assert.equal(done.left, 0);
  assert.equal(done.text, 'Goal of 10,000 reached');
  assert.equal(S.stepStatus(23456, 10000, false).progress, 2.3456);
  assert.equal(S.stepStatus(500, 7500, true).text, '7,000 to your 7,500 goal');
});

test('week numbers: the average leaves today out; today counts at goal once it’s there', () => {
  const today = '2026-12-20';
  const counts = {
    '2026-12-14': 12000,
    '2026-12-15': 4000,
    '2026-12-16': 10000,
    '2026-12-17': 0,
    '2026-12-18': 8000,
    '2026-12-19': 6000,
    '2026-12-20': 10500,
    '2026-12-13': 99999, // outside the week
  };
  assert.deepEqual(S.weekStats(counts, today, 10000), { average: 6667, fullDays: 6, atGoal: 3, counted: 7 });
  assert.deepEqual(S.weekStats({ ...counts, '2026-12-20': 300 }, today, 10000).atGoal, 2);
  assert.deepEqual(S.weekStats({ '2026-12-20': 300 }, today, 10000), { average: null, fullDays: 0, atGoal: 0, counted: 1 });
  assert.deepEqual(S.weekStats({}, today, 10000), { average: null, fullDays: 0, atGoal: 0, counted: 0 });
  assert.deepEqual(S.weekStats({ '2026-12-19': 7000, '2026-12-18': 8001 }, today, 8000).average, 7501);
});

test('the chart’s top clears the goal and the best day, on a whole thousand', () => {
  assert.equal(S.chartTop([8000, 3000], 10000), 12000);
  assert.equal(S.chartTop([15300], 10000), 18000);
  assert.equal(S.chartTop([0, 0, 0], 10000), 12000);
  assert.equal(S.chartTop([], 4000), 5000);
  assert.equal(S.chartTop([NaN, 2000], 1000), 3000);
  for (const [vals, goal] of [[[9999], 10000], [[10000], 10000], [[40000], 40000], [[123], 1000]]) {
    const top = S.chartTop(vals, goal);
    assert.ok(top > Math.max(goal, ...vals) && top % 1000 === 0, `${vals} / ${goal} → ${top}`);
  }
});

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`${failures.length} failed, ${passed} passed.`);
  process.exit(1);
}
console.log(`${passed} checks passed (week of 2026-12-20: ${S.stepWeek('2026-12-20').join(', ')}).`);
