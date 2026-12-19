// Checks two week-level rules in supabase/functions/_shared/meal-plan-core.ts:
// - which passing day a day that can't be fitted repeats (finishWeek: never one day twice, then the pick that keeps
//   the most of the coach's week by food group), on W1 rules plans for 576 body types, 3 categories and both diets;
// - the plan view's "Foods you rarely eat" rows (quizGaps, foodGroupWeek, gapRows).
//
//   node docs/meal-plans/check-week.mts
//
// Foods: W1's mapped foods (food-map.json) plus the approved list's new foods (approved-foods.json), as seeded.
// Targets mirror macroTargets in src/lib/nutrition.ts. Exit code 1 when a check fails.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRulesPlan,
  fitPlan,
  foodGroupWeek,
  gapRows,
  quizGaps,
  type ApprovedFood,
  type FoodBook,
  type FoodFacts,
  type FoodGroupKey,
  type PlanCategory,
  type PlanDay,
  type PlanTargets,
} from '../../supabase/functions/_shared/meal-plan-core.ts';
import { map, resolveW1 } from './w1-plan.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const approved = JSON.parse(readFileSync(join(here, 'approved-foods.json'), 'utf8')).foods;

// ---- food book keyed by approved-list key (the plan's food_id here)
const approvedFood = (a: any): ApprovedFood => ({
  role: a.role,
  nameEn: a.nameEn,
  nameBg: a.nameBg,
  quizEn: a.quizEn ?? null,
  inQuiz: a.inQuiz ?? true,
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
});
const book = new Map<string, FoodFacts>();
for (const [key, f] of Object.entries<any>(map.foods)) {
  const a = approved[key];
  book.set(key, { id: key, name: f.name, ...f.per100g, approved: a ? approvedFood(a) : null });
}
for (const [key, a] of Object.entries<any>(approved)) {
  if (!book.has(key) && a.status === 'new') book.set(key, { id: key, name: a.food.name, ...a.food.per100g, approved: approvedFood(a) });
}
const fb: FoodBook = book;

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

// ---- 576 body types (sex, weight, height, age, activity) and their targets
type Person = { sex: 'male' | 'female'; kg: number; cm: number; age: number; activity: number };
const people: Person[] = [];
for (const sex of ['male', 'female'] as const)
  for (const kg of [50, 60, 70, 80, 95, 110])
    for (const cm of [155, 165, 175, 185])
      for (const age of [25, 40, 55]) for (const activity of [1.2, 1.375, 1.55, 1.725]) people.push({ sex, kg, cm, age, activity });

function targetsFor(p: Person, category: PlanCategory): PlanTargets {
  const bmr = 10 * p.kg + 6.25 * p.cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const delta = { weight_loss: -0.5, maintenance: 0, lean_bulk: 0.25, dirty_bulk: 0.5 }[category] * (7700 / 7);
  const floor = p.sex === 'male' ? 1500 : 1200;
  const kcal = Math.max(bmr * p.activity + delta, floor);
  const perKg = category === 'weight_loss' ? 1.8 : category === 'maintenance' ? 2.0 : 2.2;
  const protein_g = Math.round(p.kg * perKg);
  const fat_g = Math.round((kcal * 0.25) / 9);
  const carbs_g = Math.max(0, Math.round((kcal - protein_g * 4 - fat_g * 9) / 4));
  return { kcal: Math.round(kcal), protein_g, carbs_g, fat_g, floor_kcal: floor };
}

// ---- checks
let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// 1. W1 as written, every group (what an omnivore who eats everything rarely sees before scaling).
const ALL: FoodGroupKey[] = ['oily_fish', 'vegetables', 'fruit', 'legumes', 'whole_grains', 'dairy', 'nuts'];
const w1Rows = gapRows(fb, baseline, ALL).map((r) => `${r.label} | ${r.value} | ${r.foods}`);
check(
  'W1 rows',
  same(w1Rows, [
    'Oily fish | 5 meals | Sea bass, salmon, mackerel and smoked salmon',
    'Vegetables | 400 g+ a day | Broccoli, tomatoes, red peppers, cucumbers and more',
    'Fruit | 4 days | Raspberries, kiwis, bananas and blueberries',
    'Beans, lentils, chickpeas | 2 meals | Red kidney beans',
    'Whole grains | 6 days | Rye bread, oats and rice cakes',
    'Dairy | Every day | Skyr, strained yogurt, white brine cheese, mozzarella and more',
    'Nuts and seeds | 3 meals | Almonds and cashews',
  ]),
  `\n  ${w1Rows.join('\n  ')}`,
);

// 2. Which groups count as gaps.
const allRarely = Object.fromEntries(ALL.map((k) => [k, 'rarely']));
check('a vegetarian has no oily-fish gap', same(quizGaps(allRarely, 'vegetarian'), ALL.filter((k) => k !== 'oily_fish')));
check(
  'only "rarely" counts, in the quiz order',
  same(quizGaps({ nuts: 'rarely', fruit: 'often', legumes: 'rarely', dairy: 'weekly', oily_fish: 'rarely' }, 'omnivore'), [
    'oily_fish',
    'legumes',
    'nuts',
  ]),
);
check('no quiz, no gaps', quizGaps(null, 'omnivore').length === 0 && quizGaps({}, 'vegetarian').length === 0);

// 3. Row wording at the edges, on a week built for it.
const item = (food_id: string, grams: number, role: any) => ({ food_id, grams, role, label: null });
const week: PlanDay[] = Array.from({ length: 7 }, (_, i) => ({
  day: i + 1,
  meals: [
    { meal: 'breakfast' as const, name: { en: 'Breakfast' }, items: [item('oats', 50, 'carb'), item('kiwi', 80, 'fruit'), item('garlic', 5, 'veg')] },
    {
      meal: 'dinner' as const,
      name: { en: 'Dinner' },
      items: [item('salmon', 150, 'protein'), item('broccoli', i === 3 ? 60 : 200, 'veg'), ...(i === 0 ? [item('almonds', 20, 'fat')] : [])],
    },
  ],
}));
const rows = Object.fromEntries(gapRows(fb, week, ['nuts', 'legumes', 'fruit', 'vegetables', 'oily_fish']).map((r) => [r.group, r]));
check('one meal', rows.nuts.value === '1 meal' && rows.nuts.foods === 'Almonds', JSON.stringify(rows.nuts));
check('none this week', rows.legumes.value === 'None this week' && rows.legumes.foods === null, JSON.stringify(rows.legumes));
check('every day', rows.fruit.value === 'Every day' && rows.fruit.foods === 'Kiwis', JSON.stringify(rows.fruit));
check('vegetables under 100 g a day say "Every day"', rows.vegetables.value === 'Every day', JSON.stringify(rows.vegetables));
check('broccoli before garlic (grams, not meals)', rows.vegetables.foods === 'Broccoli and garlic', JSON.stringify(rows.vegetables));
check('seven oily-fish meals', rows.oily_fish.value === '7 meals', JSON.stringify(rows.oily_fish));
const veg = foodGroupWeek(fb, week, 'vegetables');
check('vegetables: meals, days and the lightest day', veg.meals === 14 && veg.days === 7 && veg.minDayG === 65, JSON.stringify(veg));

// 4. Repeated days over the sweep.
const tagged = (days: PlanDay[], tag: string) =>
  days.reduce((n, d) => n + d.meals.filter((m) => m.items.some((i) => (fb.get(i.food_id)?.approved?.tags ?? []).includes(tag))).length, 0);
const summary: string[] = [];
for (const category of ['weight_loss', 'maintenance', 'lean_bulk'] as PlanCategory[]) {
  for (const diet of ['omnivore', 'vegetarian'] as const) {
    let plans = 0;
    let withRepeats = 0;
    let badRepeats = 0;
    let legumeShort = 0;
    let oilyShort = 0;
    let nutShort = 0;
    for (const p of people) {
      const r = buildRulesPlan({ book: fb, days: baseline, targets: targetsFor(p, category), disliked: new Set(), goTo: new Set(), diet, category });
      if (!r.ok) continue;
      plans++;
      const repeats = r.days.filter((d) => d.repeat_of);
      if (repeats.length) withRepeats++;
      const from = repeats.map((d) => d.repeat_of!);
      // A repeat copies a day that passed on its own, and no day is copied twice.
      if (new Set(from).size !== from.length || from.some((n) => r.days[n - 1].repeat_of)) badRepeats++;
      if (tagged(r.days, 'legume') < 2) legumeShort++;
      if (diet === 'omnivore' && tagged(r.days, 'oily_fish') < 2) oilyShort++;
      if (tagged(r.days, 'nuts') < 2) nutShort++;
    }
    check(`${category} ${diet}: repeats copy distinct passing days`, badRepeats === 0, `${badRepeats} plans`);
    check(`${category} ${diet}: oily fish in 2+ meals`, oilyShort === 0, `${oilyShort} plans`);
    // Legumes are on two of W1's days: a repeat keeps them unless both days fail.
    check(`${category} ${diet}: legumes in 2+ meals`, legumeShort <= Math.ceil(plans * 0.01), `${legumeShort} of ${plans} plans`);
    summary.push(
      `${`${category} ${diet}`.padEnd(23)} ${plans} plans, ${withRepeats} with a repeated day; legumes under 2 meals: ${legumeShort}; nuts under 2 meals: ${nutShort}`,
    );
  }
}
// The rescale path (fitPlan) repeats days the same way.
let fitBad = 0;
for (const p of people) {
  const f = fitPlan({ book: fb, days: baseline, targets: targetsFor(p, 'weight_loss'), category: 'weight_loss', diet: 'omnivore' });
  const from = f.days.filter((d) => d.repeat_of).map((d) => d.repeat_of!);
  if (new Set(from).size !== from.length) fitBad++;
}
check('fitPlan: repeats copy distinct days', fitBad === 0, `${fitBad} plans`);

console.log(summary.join('\n'));
console.log(`\n${passed} checks passed${failed ? `, ${failed} failed` : ''}.`);
process.exit(failed ? 1 : 0);
