#!/usr/bin/env node
// Checks the daily-tip rules (src/lib/tips-core.ts) against the tip list: node docs/tips/check.mjs (exit 1 on any
// failure). Runs on Sofia time so the DST changes of the app's first market are covered.
//
// 1. The deal: every tip once per cycle, never the same category two days running, no tip back within days of its
//    last showing, the same days for the same user every time, different orders for different users.
// 2. Delivery times: one a day at the chosen time on the local clock, across both DST changes; today only if it's
//    still more than a minute away.
// 3. Queue upkeep: a fresh queue only gets its missing days, a stale one is rebuilt; the content key notices edits.

process.env.TZ = 'Europe/Sofia';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const src = readFileSync(join(root, 'src/lib/tips-core.ts'), 'utf8');
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const T = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const { tips: rows } = JSON.parse(readFileSync(join(here, 'tips.json'), 'utf8'));
const tips = rows.map((t) => ({ id: 'id-' + t.slug, ...t }));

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

const YEARS = 3;
const DAYS = Array.from({ length: 365 * YEARS }, (_, i) => i);
const USERS = ['8f14e45f-ceea-467f-a0e6-4b1b6d4c9a01', '00000000-0000-0000-0000-000000000000', 'a', 'user-42'];

test('every tip once per cycle', () => {
  for (const uid of USERS) {
    const seq = T.tipsForDays(tips, uid, DAYS);
    for (let c = 0; (c + 1) * tips.length <= seq.length; c++) {
      const cycle = seq.slice(c * tips.length, (c + 1) * tips.length).map((t) => t.slug);
      assert.equal(new Set(cycle).size, tips.length, `${uid}, cycle ${c}: a tip came twice`);
    }
  }
});

test('never the same category two days running', () => {
  for (const uid of USERS) {
    const seq = T.tipsForDays(tips, uid, DAYS);
    for (let d = 1; d < seq.length; d++) {
      assert.notEqual(seq[d].category, seq[d - 1].category, `${uid}: day ${d} repeats ${seq[d].category}`);
    }
  }
});

test('a tip never comes back within a week', () => {
  let closest = Infinity;
  for (const uid of USERS) {
    const seq = T.tipsForDays(tips, uid, DAYS);
    const last = new Map();
    for (let d = 0; d < seq.length; d++) {
      const prev = last.get(seq[d].slug);
      if (prev != null) closest = Math.min(closest, d - prev);
      last.set(seq[d].slug, d);
    }
  }
  assert.ok(closest >= 7, `closest repeat ${closest} days`);
});

test('same user and days, same tips; asked one day at a time or all at once', () => {
  const uid = USERS[0];
  const all = T.tipsForDays(tips, uid, DAYS).map((t) => t.slug);
  assert.deepEqual(T.tipsForDays(tips, uid, DAYS).map((t) => t.slug), all);
  for (const d of [0, 1, 40, 41, 42, 500, 1000]) {
    assert.equal(T.tipsForDays(tips, uid, [d])[0].slug, all[d], `day ${d}`);
  }
  // Input order of the list doesn't matter (the server sorts by slug, a cache might not).
  assert.deepEqual(T.tipsForDays([...tips].reverse(), uid, DAYS).map((t) => t.slug), all);
});

test('different users get different orders', () => {
  const a = T.tipsForDays(tips, USERS[0], DAYS.slice(0, 60)).map((t) => t.slug);
  const b = T.tipsForDays(tips, USERS[1], DAYS.slice(0, 60)).map((t) => t.slug);
  assert.ok(a.filter((s, i) => s === b[i]).length < 10, 'orders mostly agree');
});

test('every category spread over each cycle (no long runs without one)', () => {
  for (const uid of USERS) {
    const seq = T.tipsForDays(tips, uid, DAYS);
    for (const c of T.TIP_CATEGORIES) {
      let gap = 0;
      let worst = 0;
      for (const t of seq) {
        gap = t.category === c ? 0 : gap + 1;
        worst = Math.max(worst, gap);
      }
      assert.ok(worst <= 12, `${uid}: ${worst} days without ${c}`);
    }
  }
});

test('day numbers count calendar days from 1 Jan 2026', () => {
  assert.equal(T.dayNumber('2026-01-01'), 0);
  assert.equal(T.dayNumber('2026-03-29'), 87); // EU DST starts on 2026-03-29
  assert.equal(T.dayNumber('2026-03-30'), 88);
  assert.equal(T.dayNumber('2026-12-19'), 352);
  assert.equal(T.dayNumber('2027-01-01'), 365);
  assert.equal(T.dayNumber('2025-12-31'), 0); // a clock set too early still gets a tip
});

const at = (y, m, d, h, min) => new Date(y, m - 1, d, h, min, 0, 0);
const hhmm = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

test('one delivery a day at the chosen local time', () => {
  const slots = T.tipSlots(at(2026, 12, 19, 9, 0), '10:00:00');
  assert.equal(slots.length, T.TIP_DAYS_AHEAD);
  assert.equal(slots[0].day, '2026-12-19');
  assert.equal(slots[1].day, '2026-12-20');
  assert.equal(slots.at(-1).day, '2027-01-15');
  for (const s of slots) assert.equal(hhmm(s.at), '10:00');
  assert.equal(new Set(slots.map((s) => s.day)).size, slots.length);
});

test('today only while it is more than a minute away', () => {
  assert.equal(T.tipSlots(at(2026, 12, 19, 9, 58, 30), '09:59')[0].day, '2026-12-20');
  assert.equal(T.tipSlots(at(2026, 12, 19, 9, 57), '09:59')[0].day, '2026-12-19');
  assert.equal(T.tipSlots(at(2026, 12, 19, 23, 0), '10:00')[0].day, '2026-12-20');
  assert.equal(T.tipSlots(at(2026, 12, 19, 23, 0), '10:00').length, T.TIP_DAYS_AHEAD);
});

test('DST changes keep the time on the clock', () => {
  // Sofia: clocks go forward on 2027-03-28 and back on 2026-10-25.
  for (const [now, time] of [
    [at(2027, 3, 20, 12, 0), '09:15'],
    [at(2026, 10, 20, 12, 0), '22:45'],
    [at(2027, 3, 27, 12, 0), '03:30'], // 03:00–04:00 doesn't exist on the 28th: lands at 04:30 that day
  ]) {
    const slots = T.tipSlots(now, time);
    const days = new Set(slots.map((s) => s.day));
    assert.equal(days.size, slots.length, `${time}: a day twice`);
    for (const s of slots) {
      if (time === '03:30' && s.day === '2027-03-28') continue;
      assert.equal(hhmm(s.at), time, `${time} on ${s.day}`);
    }
    for (let i = 1; i < slots.length; i++) {
      assert.equal(T.dayNumber(slots[i].day) - T.dayNumber(slots[i - 1].day), 1, `${time}: gap before ${slots[i].day}`);
    }
  }
});

test('times from the database and bad input', () => {
  assert.deepEqual(T.parseTipTime('07:05:00'), { hour: 7, minute: 5 });
  assert.deepEqual(T.parseTipTime('7:05'), { hour: 7, minute: 5 });
  assert.equal(T.parseTipTime('24:00'), null);
  assert.equal(T.parseTipTime('10:60'), null);
  assert.equal(T.parseTipTime(''), null);
  assert.equal(T.parseTipTime(null), null);
  assert.deepEqual(T.tipSlots(new Date(), 'soon'), []);
  assert.equal(T.fmtTipTime({ hour: 7, minute: 5 }), '07:05');
});

test('queue upkeep: top up a fresh queue, rebuild a stale one', () => {
  const ids = (days) => days.map((d) => T.tipId(d));
  const wanted = ids(['2026-12-20', '2026-12-21', '2026-12-22']);
  const queued = ids(['2026-12-19', '2026-12-20', '2026-12-21']);
  assert.deepEqual(T.planTips({ wanted, queued, fresh: true }), {
    cancel: [T.tipId('2026-12-19')],
    schedule: [T.tipId('2026-12-22')],
  });
  assert.deepEqual(T.planTips({ wanted, queued, fresh: false }), { cancel: queued, schedule: wanted });
  assert.deepEqual(T.planTips({ wanted, queued: wanted, fresh: true }), { cancel: [], schedule: [] });
  assert.ok(T.isTipId('tip-2026-12-20'));
  assert.ok(!T.isTipId('fasting-window-start'));
  assert.ok(!T.isTipId('workout-alert'));
});

test('content key notices an added, hidden or reworded tip, not the order', () => {
  const key = T.tipsContentKey(tips);
  assert.equal(T.tipsContentKey([...tips].reverse()), key);
  assert.notEqual(T.tipsContentKey(tips.slice(1)), key);
  assert.notEqual(T.tipsContentKey(tips.map((t, i) => (i === 3 ? { ...t, body: t.body + ' ' } : t))), key);
  assert.notEqual(T.tipsContentKey([...tips, { ...tips[0], slug: 'new-one' }]), key);
});

test('notification text: category emoji, title, body', () => {
  const n = T.tipNotification(tips.find((t) => t.slug === 'caffeine-curfew'));
  assert.equal(n.title, '🌙 Caffeine curfew');
  assert.match(n.body, /^Caffeine stays/);
  for (const c of T.TIP_CATEGORIES) {
    assert.ok(T.TIP_EMOJI[c] && T.TIP_LABEL[c], c);
    assert.ok(tips.some((t) => t.category === c), `no ${c} tips`);
  }
});

test('small lists still deal (one tip, one category)', () => {
  assert.deepEqual(T.tipsForDays([], 'u', [0, 1]), []);
  assert.deepEqual(T.tipsForDays(tips.slice(0, 1), 'u', [0, 1, 2]).map((t) => t.slug), Array(3).fill(tips[0].slug));
  const water = tips.filter((t) => t.category === 'hydration');
  const seq = T.tipsForDays(water, 'u', DAYS.slice(0, water.length * 3));
  for (let d = 1; d < seq.length; d++) assert.notEqual(seq[d].slug, seq[d - 1].slug, `day ${d}`);
});

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`${failures.length} failed, ${passed} passed.`);
  process.exit(1);
}
const seq = T.tipsForDays(tips, USERS[0], DAYS.slice(0, 8));
console.log(`${passed} checks passed (${tips.length} tips; first days for one user: ${seq.map((t) => t.slug).join(', ')}).`);
