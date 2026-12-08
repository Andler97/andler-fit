#!/usr/bin/env node
// Totals a reference meal plan per meal and per day, so plan numbers are computed, never estimated.
//
//   node docs/meal-plans/check-plan.mjs docs/meal-plans/examples/W1-weight-loss-1500.json
//   node docs/meal-plans/check-plan.mjs <plan.json> --kcal 1500 --protein 110
//
// Food values come from food-values.json next to this script (approximate per 100 g).
// Meal shares and the ±15 % band mirror MEALS / BAND in src/lib/diary.ts.
// Exit code 1 on an unknown food key or a broken plan; targets only print warnings.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { foods } = JSON.parse(readFileSync(join(here, 'food-values.json'), 'utf8'));

const args = process.argv.slice(2);
const planPath = args.find((a) => !a.startsWith('--'));
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : null;
};
if (!planPath) {
  console.error('usage: node check-plan.mjs <plan.json> [--kcal N] [--protein N]');
  process.exit(1);
}
const plan = JSON.parse(readFileSync(planPath, 'utf8'));
const targetKcal = flag('kcal');
const targetProtein = flag('protein');

const SHARES = { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 }; // src/lib/diary.ts
const BAND = 0.15;
const KEYS = ['kcal', 'protein', 'carbs', 'fat'];
const zero = () => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
const add = (a, b) => KEYS.forEach((k) => (a[k] += b[k]));
const fmt = (t) =>
  `${String(Math.round(t.kcal)).padStart(5)} kcal  P ${t.protein.toFixed(0).padStart(3)}  C ${t.carbs
    .toFixed(0)
    .padStart(3)}  F ${t.fat.toFixed(0).padStart(3)}`;

let failed = false;
const week = zero();
const warnings = [];

for (const day of plan.days) {
  const dayTotal = zero();
  const rows = [];
  for (const meal of day.meals) {
    const t = zero();
    for (const item of meal.items) {
      const f = foods[item.food];
      if (!f) {
        console.error(`Day ${day.day} ${meal.meal}: unknown food "${item.food}"`);
        failed = true;
        continue;
      }
      if (!(item.grams > 0)) {
        console.error(`Day ${day.day} ${meal.meal}: "${item.food}" needs grams > 0`);
        failed = true;
        continue;
      }
      KEYS.forEach((k) => (t[k] += (f.per100g[k] * item.grams) / 100));
    }
    add(dayTotal, t);
    rows.push({ meal, t });
  }
  add(week, dayTotal);

  const label = day.weekday?.en ? `${day.day} ${day.weekday.en}` : `${day.day}`;
  console.log(`\nDay ${label}`);
  for (const { meal, t } of rows) {
    const share = t.kcal / dayTotal.kcal;
    const expected = SHARES[meal.meal];
    const inBand = expected == null || Math.abs(share - expected) <= expected * BAND;
    const name = (meal.name?.en ?? meal.ref ?? '').slice(0, 38);
    console.log(
      `  ${meal.meal.padEnd(9)} ${name.padEnd(38)} ${fmt(t)}  ${(share * 100).toFixed(0).padStart(2)} %${
        inBand ? '' : `  (diary aims ${Math.round(expected * 100)} %)`
      }`,
    );
  }
  const pctFat = ((dayTotal.fat * 9) / dayTotal.kcal) * 100;
  console.log(`  ${'TOTAL'.padEnd(48)} ${fmt(dayTotal)}  fat ${pctFat.toFixed(0)} % of kcal`);

  // Same limits as the app (KCAL_TOLERANCE, FAT_SHARE in meal-plan-core.ts; owner, 2026-12-09).
  if (targetKcal && Math.abs(dayTotal.kcal - targetKcal) > targetKcal * 0.075)
    warnings.push(`Day ${day.day}: ${Math.round(dayTotal.kcal)} kcal is more than 7.5 % from ${targetKcal}`);
  if (pctFat < 18 || pctFat > 35) warnings.push(`Day ${day.day}: fat is ${pctFat.toFixed(1)} % of kcal (allowed 18–35 %)`);
  if (targetProtein && dayTotal.protein < targetProtein * 0.95)
    warnings.push(`Day ${day.day}: protein ${dayTotal.protein.toFixed(0)} g is under ${targetProtein} g`);
}

const n = plan.days.length || 1;
console.log(`\nAverage per day: ${fmt({ kcal: week.kcal / n, protein: week.protein / n, carbs: week.carbs / n, fat: week.fat / n })}`);
if (warnings.length) console.log(`\nWarnings:\n  ${warnings.join('\n  ')}`);
process.exit(failed ? 1 : 0);
