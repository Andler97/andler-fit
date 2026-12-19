#!/usr/bin/env node
// Checks the training rules against the library: node docs/training/check.mjs (exit 1 on any failure).
//
// 1. Every plan (focus × level × 2–5 days × every gear set × 3 blocks): full-body workouts with a pull, nothing the
//    gear doesn't allow or above the level, no exercise twice in a workout, own rep ranges kept, timed moves varied.
// 2. Progression targets for typical histories (src/lib/training-core.ts `suggest`).
// 3. The open-workout logic (src/lib/workout-core.ts): ticks, weight carry-over, timers, rests, saving.
//
// Both modules are transpiled with the repo's TypeScript; they have no runtime imports.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const load = async (file) => {
  const src = readFileSync(join(root, file), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};
const T = await load('src/lib/training-core.ts');
const W = await load('src/lib/workout-core.ts');

const { exercises } = JSON.parse(readFileSync(join(here, 'exercises.json'), 'utf8'));
const lib = exercises.map((e) => ({
  id: 'id-' + e.slug,
  slug: e.slug,
  name: e.name,
  pattern: e.pattern,
  mode: e.mode,
  primary: e.primary,
  secondary: e.secondary ?? [],
  gear: e.gear,
  difficulty: e.difficulty,
  rank: e.rank,
  unilateral: !!e.unilateral,
  reps: e.reps ?? null,
  cues: e.cues,
}));
const ex = (slug) => lib.find((e) => e.slug === slug);
let passed = 0;
const failures = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`${name}: ${e.message.split('\n')[0]}`);
  }
};

// ---------- 1. plans ----------

const GEAR = ['dumbbells', 'bench', 'pullup_bar', 'barbell', 'rack', 'machine', 'cable'];
const lvl = (l) => T.LEVELS.indexOf(l);
const problems = [];
let combos = 0;
const minutes = new Set();
for (const focus of ['loss', 'gain', 'recomp'])
  for (const level of T.LEVELS)
    for (let days = T.MIN_DAYS; days <= T.MAX_DAYS; days++)
      for (let mask = 0; mask < 1 << GEAR.length; mask++) {
        const gear = GEAR.filter((_, i) => mask & (1 << i));
        const s = { focus, level, days, gear };
        for (let block = 0; block < 3; block++) {
          combos++;
          const ws = T.buildWorkouts(lib, s, block);
          const at = `${JSON.stringify(s)} block ${block}`;
          if (ws.length !== days) problems.push(`${at}: ${ws.length} workouts`);
          const timed = [];
          for (const w of ws) {
            minutes.add(w.minutes);
            const ids = w.items.map((i) => i.exercise.id);
            if (new Set(ids).size !== ids.length) problems.push(`${at} ${w.key}: an exercise twice`);
            if (w.items.filter((i) => i.block === 'strength').length !== 4) problems.push(`${at} ${w.key}: not 4 strength`);
            if (!w.items.some((i) => i.exercise.pattern === 'pull_h' || i.exercise.pattern === 'pull_v'))
              problems.push(`${at} ${w.key}: no pull`);
            if (focus !== 'gain' && !w.items.some((i) => i.block === 'conditioning')) problems.push(`${at} ${w.key}: no HIIT`);
            if (w.minutes < 15 || w.minutes > 60) problems.push(`${at} ${w.key}: ${w.minutes} min`);
            for (const it of w.items) {
              const e = it.exercise;
              if (!e.gear.every((g) => T.withChair(gear).includes(g))) problems.push(`${at}: ${e.slug} needs ${e.gear}`);
              if (lvl(e.difficulty) > lvl(level)) problems.push(`${at}: ${e.slug} above level`);
              if ((it.rx.seconds != null) !== (e.mode === 'seconds')) problems.push(`${at}: ${e.slug} reps/seconds mix-up`);
              if (it.rx.reps && e.reps && (it.rx.reps[0] !== e.reps[0] || it.rx.reps[1] !== e.reps[1]))
                problems.push(`${at}: ${e.slug} lost its own rep range`);
              if (e.mode === 'seconds') timed.push(e.slug);
            }
          }
          if (days >= 3 && timed.length >= 3 && new Set(timed).size === 1)
            problems.push(`${at}: the same timed move every time (${timed[0]})`);
        }
      }
test(`plans (${combos} combinations)`, () => assert.deepEqual(problems.slice(0, 5), []));

// ---------- 2. progression ----------

const S = (reps, w = null, seconds = null) => ({ reps, weight_kg: w, seconds });
const suggest = (slug, rx, last) => {
  const e = ex(slug);
  return T.suggest(e, rx, last, T.harderVariant(lib, e, []));
};
const pick = (t) => [t.weight, t.reps, t.seconds];
test('first time with a weight', () => {
  const t = suggest('goblet-squat', { sets: 3, reps: [8, 12], rest: 75 }, null);
  assert.deepEqual(pick(t), [null, 8, null]);
  assert.match(t.note, /^First time/);
});
test('reps up, then weight up', () => {
  const rx = { sets: 3, reps: [8, 12], rest: 75 };
  assert.deepEqual(pick(suggest('goblet-squat', rx, [S(12, 16), S(11, 16), S(10, 16)])), [16, 11, null]);
  assert.deepEqual(pick(suggest('goblet-squat', rx, [S(12, 16), S(12, 16), S(12, 16)])), [18, 8, null]);
  assert.deepEqual(pick(suggest('barbell-bench-press', rx, [S(12, 60), S(12, 62.5), S(9, 62.5)])), [62.5, 10, null]);
});
test('bodyweight: +1 rep, then a harder variation', () => {
  assert.deepEqual(pick(suggest('incline-push-up', { sets: 2, reps: [12, 15], rest: 45 }, [S(10), S(9)])), [null, 10, null]);
  const t = suggest('push-up', { sets: 3, reps: [8, 12], rest: 75 }, [S(12), S(13), S(12)]);
  assert.match(t.note, /ready for Decline push-up/);
});
test('holds: +5 s once every set lasted, capped', () => {
  assert.equal(suggest('plank', { sets: 3, seconds: 20, rest: 30 }, [S(null, null, 20), S(null, null, 20)]).seconds, 25);
  assert.equal(suggest('plank', { sets: 3, seconds: 30, rest: 30 }, [S(null, null, 30), S(null, null, 22)]).seconds, 30);
  assert.equal(suggest('plank', { sets: 3, seconds: 20, rest: 30 }, [S(null, null, 50), S(null, null, 50)]).seconds, 50);
});
test('own rep range in the prescription', () => {
  const rx = T.prescription('strength', ex('chin-up'), { focus: 'loss', level: 'intermediate', days: 3, gear: ['pullup_bar'] });
  assert.deepEqual(rx.reps, [5, 10]);
});
test('dates', () => {
  assert.equal(T.weekStart('2026-12-19'), '2026-12-14');
  assert.equal(T.blockFor('2026-11-20', '2026-12-19'), 1);
  assert.equal(T.nextBlockStart('2026-11-20', '2026-12-19'), '2027-01-15');
  assert.equal(T.nextWorkoutIndex('C', 3), 0);
  assert.equal(T.nextWorkoutIndex(null, 3), 0);
});

// ---------- 3. the open workout ----------

const set = (o = {}) => ({ weight: '', reps: '', seconds: '', done: false, ...o });
const item = (o = {}) => ({
  exerciseId: 'e1',
  block: 'strength',
  rx: { sets: 3, reps: [8, 12], rest: 90 },
  loaded: false,
  unilateral: false,
  target: { weight: null, reps: 10, seconds: null, note: null },
  last: null,
  lastSets: null,
  sets: [set({ reps: '10' }), set({ reps: '10' }), set({ reps: '10' })],
  ...o,
});
const hold = (o = {}) =>
  item({
    block: 'isometric',
    rx: { sets: 2, seconds: 30, rest: 30 },
    target: { weight: null, reps: null, seconds: 30, note: null },
    sets: [set({ seconds: '30' }), set({ seconds: '30' })],
    ...o,
  });
const draft = (items) => ({
  v: 2,
  id: 'x',
  uid: 'u',
  key: 'A',
  title: 'Workout A',
  performedOn: '2026-12-19',
  startedAt: new Date(0).toISOString(),
  lastSetAt: null,
  items,
  rest: null,
  timer: null,
});

test('tick fills from the target and starts the rest', () => {
  const { draft: x } = W.tickSet(draft([item({ sets: [set(), set()] })]), 0, 0, 1000);
  assert.equal(x.items[0].sets[0].reps, '10');
  assert.deepEqual(x.rest, { endsAt: 91000, total: 90, from: 0 });
});
test('a weighted set needs a weight; a new weight carries on', () => {
  const r = W.tickSet(draft([item({ loaded: true })]), 0, 0, 1000);
  assert.equal(r.missing, 'weight');
  const d = W.editSet(r.draft, 0, 0, 'weight', '16');
  assert.deepEqual(
    d.items[0].sets.map((x) => x.weight),
    ['16', '16', '16'],
  );
});
test('a hold runs out, rests, and the next one starts on its own', () => {
  let r = W.advance(W.startTimer(draft([hold()]), 0, 0, 0), 35100);
  assert.deepEqual(r.ticks, ['timerDone']);
  r = W.advance(r.draft, 65200);
  assert.deepEqual(r.ticks, ['restDone', 'chained']);
});
test('nothing logged unseen after time away', () => {
  const r = W.advance(W.startTimer(draft([hold()]), 0, 0, 0), 600000);
  assert.equal(r.draft.items[0].sets[1].done, false);
  assert.equal(r.draft.timer, null);
});
test('one-sided hold stopped on side 2 logs side 2', () => {
  const d = W.startTimer(draft([hold({ unilateral: true })]), 0, 0, 0);
  assert.equal(W.stopTimer(d, 5000 + 35000 + 12000).items[0].sets[0].seconds, '12');
  assert.equal(W.stopTimer(d, 7000).items[0].sets[0].done, false); // false start
});
test('the ping for a countdown left running in the background', () => {
  const name = (i) => ['Plank', 'Goblet squat'][i];
  const d = draft([hold(), item()]);
  assert.equal(W.workoutAlert(d, name), null);
  const t = W.startTimer(d, 0, 0, 0); // 5 s to get ready, 30 s of work
  assert.deepEqual(W.workoutAlert(t, name), { at: 35000, title: 'Time!', body: 'Plank, set 1 is done.' });
  const r = W.advance(t, 35000).draft; // 30 s of rest, leading into the next hold
  assert.deepEqual(W.workoutAlert(r, name), { at: 65000, title: 'Rest’s over', body: 'Next up: Plank, set 2.' });
  const s = W.tickSet(r, 0, 1, 40000).draft; // that hold ticked by hand during the rest: a new rest, a new next set
  assert.deepEqual(W.workoutAlert(s, name), { at: 70000, title: 'Rest’s over', body: 'Next up: Goblet squat, set 1.' });
  const all = draft([hold({ sets: [set({ seconds: '30', done: true })] })]);
  assert.equal(W.workoutAlert({ ...all, rest: { endsAt: 9000, total: 30, from: 0 } }, name), null); // nothing left
});
test('which record an exercise keeps', () => {
  assert.equal(T.recordKind(ex('goblet-squat')), 'weight');
  assert.equal(T.recordKind(ex('push-up')), 'reps');
  assert.equal(T.recordKind(ex('plank')), 'seconds');
  assert.equal(T.recordKind(ex('burpees')), null); // intervals: the plan sets the time
  const bests = { heaviest: { weight: 18, reps: 8, on: '2026-12-01' }, mostReps: null, longest: null, sessions: 4, firstOn: '2026-11-02' };
  assert.deepEqual(T.bestFor(ex('goblet-squat'), bests), { kind: 'weight', weight: 18, reps: 8, on: '2026-12-01' });
  assert.equal(T.bestFor(ex('push-up'), bests), null);
  assert.equal(T.bestText({ kind: 'reps', reps: 12, on: '' }, true), '12 reps a side');
  assert.equal(T.sessionTop('weight', [S(12, 16), S(8, 18)]), 18);
  assert.equal(T.sessionTop('reps', [S(14), S(20, 10)]), 14); // weighted sets don't count as bodyweight reps
});
test('new bests: beat the record, then the sets before it today', () => {
  const best = { kind: 'weight', weight: 16, reps: 12, on: '2026-12-12' };
  const sets = [
    set({ weight: '16', reps: '12', done: true }), // ties the record
    set({ weight: '18', reps: '8', done: true }), // heavier
    set({ weight: '18', reps: '8', done: true }), // ties today's
    set({ weight: '18', reps: '9', done: false }), // not ticked
  ];
  assert.deepEqual(W.recordSets({ best, sets }), [false, true, false, false]);
  assert.deepEqual(W.recordSets({ best: null, sets }), [false, false, false, false]); // first time: nothing to beat
  assert.deepEqual(W.recordSets({ sets }), [false, false, false, false]); // a draft from before bests
  assert.deepEqual(W.recordSets({ best, sets: [set({ weight: '16,04', reps: '12', done: true })] }), [false]); // 16.0 as saved
  const reps = { kind: 'reps', reps: 12, on: '' };
  assert.deepEqual(W.recordSets({ best: reps, sets: [set({ reps: '13', done: true }), set({ reps: '14', done: true })] }), [true, true]);
  const hold = { kind: 'seconds', seconds: 45, on: '' };
  assert.deepEqual(W.recordSets({ best: hold, sets: [set({ seconds: '45', done: true }), set({ seconds: '50', done: true })] }), [false, true]);
  // The summary's line: today's last record set, and the record it beat.
  assert.deepEqual(W.newBest({ best, sets }), {
    now: { kind: 'weight', weight: 18, reps: 8, on: '' },
    was: best,
  });
  assert.equal(W.newBest({ best, sets: sets.slice(0, 1) }), null);
  // The card shows the record only when last time's sets don't.
  assert.equal(T.bestIn(best, [S(12, 16), S(11, 16)]), true);
  assert.equal(T.bestIn(best, [S(11, 16)]), false);
  assert.equal(T.bestIn(reps, [S(12, 10)]), false); // 12 reps with a weight isn't the bodyweight record
});
test('saved sets and the finish time', () => {
  const it = item({ loaded: true, sets: [set({ reps: '10', weight: '16,25', done: true }), set({ reps: '0', done: true })] });
  assert.deepEqual(W.doneSets(it), [{ set_number: 1, reps: 10, seconds: null, weight_kg: 16.3 }]);
  const start = Date.parse('2026-12-19T10:00:00Z');
  const d = { startedAt: new Date(start).toISOString(), lastSetAt: start + 40 * 60_000 };
  assert.equal(W.finishTime(d, start + 5 * 3600_000), start + 41 * 60_000);
});

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`${passed} checks passed (${combos} plans; workouts ${[...minutes].sort((a, b) => a - b).join('/')} min).`);
