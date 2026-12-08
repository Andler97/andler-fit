// Fits W1 to the six calibration people in categories.md the way the app does (fitPlan in
// supabase/functions/_shared/meal-plan-core.ts: scaling, a second snack on short days, a repeated day in place of
// one that can't be fitted, validation) and prints the checks the way check-plan.mjs does.
//
//   node docs/meal-plans/scale-w1.mts                           # weight-loss targets, a summary per person
//   node docs/meal-plans/scale-w1.mts --category maintenance    # or lean_bulk / dirty_bulk (W1 is a weight-loss week)
//   node docs/meal-plans/scale-w1.mts --person 2 --detail       # every meal and item for one person
//
// Foods: per-100 g values of the mapped foods rows (food-map.json); bounds, steps and tags from approved-foods.json.
// Targets mirror macroTargets in src/lib/nutrition.ts. Exit code 1 when any scaled plan fails validation.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dayTotals,
  FAT_SHARE,
  fitNotes,
  fitPlan,
  KCAL_TOLERANCE,
  mealTotals,
  MEAL_SHARES,
  type ApprovedFood,
  type FoodFacts,
  type PlanCategory,
  type PlanDay,
  type PlanTargets,
} from '../../supabase/functions/_shared/meal-plan-core.ts';
import { map, resolveW1 } from './w1-plan.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const approved = JSON.parse(readFileSync(join(here, 'approved-foods.json'), 'utf8')).foods;

// ---- food book keyed by food-map key (the plan's food_id here)
const book = new Map<string, FoodFacts>();
for (const [key, f] of Object.entries<any>(map.foods)) {
  const a = approved[key];
  const ap: ApprovedFood | null = a
    ? {
        role: a.role,
        nameEn: a.nameEn,
        nameBg: a.nameBg,
        vegetarian: a.vegetarian,
        isTreat: a.treat,
        group: a.group,
        minG: a.minG,
        maxG: a.maxG,
        stepG: a.stepG,
        unitG: a.unitG,
        unitEn: a.unitEn,
        shopByCount: a.shopByCount,
        tags: a.tags,
      }
    : null;
  book.set(key, { id: key, name: f.name, ...f.per100g, approved: ap });
}

const baseline: PlanDay[] = resolveW1().map((d: any) => ({
  day: d.day,
  tip: d.tip,
  meals: d.meals.map((m: any) => ({
    meal: m.meal,
    ref: m.ref,
    name: m.name,
    items: m.items.map((it: any) => ({ food_id: it.key, grams: it.grams, role: it.role, label: it.label ? { en: it.label } : null })),
  })),
}));

// ---- people and targets (categories.md calibration table; math as in src/lib/nutrition.ts)
type Sex = 'male' | 'female';
const ACTIVITY = { light: 1.375, moderate: 1.55, active: 1.725 } as const;
const PEOPLE: { label: string; sex: Sex; kg: number; cm: number; age: number; activity: keyof typeof ACTIVITY }[] = [
  { label: 'Woman, 55 kg, 160 cm, 30 y, light', sex: 'female', kg: 55, cm: 160, age: 30, activity: 'light' },
  { label: 'Woman, 60 kg, 165 cm, 28 y, moderate', sex: 'female', kg: 60, cm: 165, age: 28, activity: 'moderate' },
  { label: 'Woman, 70 kg, 170 cm, 35 y, moderate', sex: 'female', kg: 70, cm: 170, age: 35, activity: 'moderate' },
  { label: 'Man, 68 kg, 172 cm, 30 y, light', sex: 'male', kg: 68, cm: 172, age: 30, activity: 'light' },
  { label: 'Man, 80 kg, 180 cm, 30 y, moderate', sex: 'male', kg: 80, cm: 180, age: 30, activity: 'moderate' },
  { label: 'Man, 90 kg, 185 cm, 25 y, active', sex: 'male', kg: 90, cm: 185, age: 25, activity: 'active' },
];

function targetsFor(p: (typeof PEOPLE)[number], category: PlanCategory): PlanTargets {
  const bmr = 10 * p.kg + 6.25 * p.cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const tdee = bmr * ACTIVITY[p.activity];
  const delta = { weight_loss: -0.5, maintenance: 0, lean_bulk: 0.25, dirty_bulk: 0.5 }[category] * (7700 / 7);
  const floor = p.sex === 'male' ? 1500 : 1200;
  const kcal = Math.max(tdee + delta, floor);
  const perKg = category === 'weight_loss' ? 1.8 : category === 'maintenance' ? 2.0 : 2.2;
  const protein_g = Math.round(p.kg * perKg);
  const fat_g = Math.round((kcal * 0.25) / 9);
  const carbs_g = Math.max(0, Math.round((kcal - protein_g * 4 - fat_g * 9) / 4));
  return { kcal: Math.round(kcal), protein_g, carbs_g, fat_g, floor_kcal: floor };
}

// ---- args
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : null;
};
const category = (flag('category') ?? 'weight_loss') as PlanCategory;
if (!MEAL_SHARES[category]) {
  console.error('category must be weight_loss, maintenance, lean_bulk or dirty_bulk');
  process.exit(1);
}
const only = flag('person') ? Number(flag('person')) : null;
const detail = args.includes('--detail');

const name = (id: string) => book.get(id)?.approved?.nameEn ?? book.get(id)?.name ?? id;
const pad = (v: number | string, n: number) => String(v).padStart(n);
const pct = (share: number) => Math.round(share * 1000) / 10;
const fmt = (t: { kcal: number; protein: number; carbs: number; fat: number }) =>
  `${pad(Math.round(t.kcal), 5)} kcal  P ${pad(Math.round(t.protein), 3)}  C ${pad(Math.round(t.carbs), 3)}  F ${pad(Math.round(t.fat), 3)}`;

let failed = 0;
const summary: string[] = [];
console.log(`W1 scaled to ${category.replace('_', ' ')} targets\n`);

PEOPLE.forEach((person, idx) => {
  const n = idx + 1;
  if (only && only !== n) return;
  const t = targetsFor(person, category);
  const fitted = fitPlan({ book, days: baseline, targets: t, category, diet: 'omnivore' });
  const days = fitted.days;
  const v = fitted.validation;
  const floorNote = t.kcal === t.floor_kcal ? ' (floor)' : '';
  console.log(`${n}. ${person.label}: ${t.kcal} kcal${floorNote}, protein ${t.protein_g} g, fat ${t.fat_g} g`);

  if (detail) {
    days.forEach((d, di) => {
      const total = dayTotals(book, d);
      console.log(`\n  Day ${d.day}`);
      const dropped = baseline[di].meals.filter((b) => !d.meals.some((m) => m.ref === b.ref)).map((b) => b.meal);
      if (dropped.length) console.log(`    (dropped: ${dropped.join(', ')})`);
      d.meals.forEach((m) => {
        const before = baseline[di].meals.find((b) => b.ref === m.ref && b.meal === m.meal);
        const mt = mealTotals(book, m);
        console.log(`    ${m.meal.padEnd(9)} ${(m.name.en ?? '').slice(0, 40).padEnd(40)} ${fmt(mt)}  ${pad(Math.round((mt.kcal / total.kcal) * 100), 2)} %`);
        m.items.forEach((it, ii) => {
          const was = before?.items[ii]?.grams;
          const change = was == null || it.grams === was ? '' : `  (W1 ${was} g)`;
          console.log(`      ${name(it.food_id).padEnd(34)} ${pad(it.grams, 5)} g${change}`);
        });
      });
      console.log(`    ${'TOTAL'.padEnd(50)} ${fmt(total)}  fat ${Math.round(((total.fat * 9) / total.kcal) * 100)} %`);
    });
    console.log('');
  }

  console.log('   Day   kcal   vs target  protein   carbs   fat  fat %');
  for (const c of v.days) {
    const diff = ((c.kcal - t.kcal) / t.kcal) * 100;
    console.log(
      `   ${pad(c.day, 3)} ${pad(c.kcal, 6)} ${pad((diff >= 0 ? '+' : '') + diff.toFixed(1) + ' %', 11)} ${pad(c.protein, 8)} ${pad(c.carbs, 7)} ${pad(c.fat, 5)} ${pad(c.fatPct + ' %', 6)}`,
    );
  }
  if (v.errors.length) {
    failed++;
    console.log(`   FAIL: ${v.errors.length} error(s)`);
    for (const e of v.errors) console.log(`     - ${e}`);
  } else {
    console.log(
      `   OK: every day within ${pct(KCAL_TOLERANCE)} % of kcal, protein >= 95 %, fat ${pct(FAT_SHARE.min)}-${pct(FAT_SHARE.max)} %`,
    );
  }
  for (const note of fitNotes(days)) console.log(`   ${note}`);
  if (v.warnings.length) console.log(`   ${v.warnings.length} warning(s)${detail ? ':\n     - ' + v.warnings.join('\n     - ') : ' (meal shares; --detail lists them)'}`);
  console.log('');
  summary.push(`${n}. ${person.label.padEnd(38)} ${pad(t.kcal, 5)} kcal  ${v.ok ? 'OK' : `FAIL (${v.errors.length})`}`);
});

if (!only) console.log(`Summary\n  ${summary.join('\n  ')}`);
process.exit(failed ? 1 : 0);
