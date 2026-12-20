// Checks the week-level rules in supabase/functions/_shared/meal-plan-core.ts:
// - which passing day a day that can't be fitted repeats (finishWeek: never one day twice, then the pick that keeps
//   the most of the coach's week by food group), on W1 rules plans for 576 body types, 3 categories and both diets;
// - the plan view's "Foods you rarely eat" rows (quizGaps, foodGroupWeek, gapRows);
// - the foods put in for those gaps (closeGaps, GAP_GOALS, gapNotes) and the dish names swaps leave (renameDish).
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
  GAP_GOALS,
  gapNotes,
  gapRows,
  QUIZ_FOOD_GROUPS,
  quizGaps,
  renameDish,
  swapDislikesByRules,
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
      `${`${category} ${diet}`.padEnd(23)} ${plans} plans, ${withRepeats} with a repeated day; legumes under 2 meals: ${legumeShort}; nuts under 2 meals (no gaps asked): ${nutShort}`,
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

// 5. Gap foods (closeGaps): rules plans for someone who rarely eats oily fish, legumes, whole grains and nuts.
const GAPS: FoodGroupKey[] = ['oily_fish', 'legumes', 'whole_grains', 'nuts'];
const goalCount = (days: PlanDay[], g: FoodGroupKey) => {
  const w = foodGroupWeek(fb, days, g);
  return GAP_GOALS[g]!.per === 'days' ? w.days : w.meals;
};
const groupMeals = (days: PlanDay[]) => QUIZ_FOOD_GROUPS.map((g) => foodGroupWeek(fb, days, g.key).meals);
const gapItems = (days: PlanDay[]) => days.flatMap((d) => d.meals.flatMap((m) => m.items.filter((i) => i.gap)));
const gapSummary: string[] = [];
for (const category of ['weight_loss', 'maintenance', 'lean_bulk'] as PlanCategory[]) {
  for (const diet of ['omnivore', 'vegetarian'] as const) {
    const gaps = quizGaps(Object.fromEntries(GAPS.map((g) => [g, 'rarely'])), diet);
    let lost = 0;
    let worse = 0;
    let changedCovered = 0;
    let markedSource = 0;
    let badMark = 0;
    let plans = 0;
    const short: Record<string, number> = {};
    const shortBefore: Record<string, number> = {};
    for (const p of people) {
      const input = { book: fb, days: baseline, targets: targetsFor(p, category), disliked: new Set<string>(), goTo: new Set<string>(), diet, category };
      const a = buildRulesPlan(input);
      const b = buildRulesPlan({ ...input, gaps });
      if (a.ok !== b.ok) lost++;
      if (!b.ok) continue;
      plans++;
      // Never less of any quiz group than the coach's week as fitted, in meals.
      const before = groupMeals(a.days);
      if (groupMeals(b.days).some((n, g) => n < before[g])) worse++;
      // A week that already covers every gap is left as it is.
      if (gaps.every((g) => goalCount(a.days, g) >= GAP_GOALS[g]!.n) && JSON.stringify(a.days) !== JSON.stringify(b.days)) changedCovered++;
      // Stored source days stay without gap foods, so a rescale closes the gaps for its own targets.
      if (gapItems(b.sourceDays).length) markedSource++;
      if (gapItems(b.days).some((i) => !gaps.includes(i.gap!) || !foodGroupWeek(fb, [{ day: 1, meals: [{ meal: 'snack', name: { en: '' }, items: [i] }] }], i.gap!).meals)) badMark++;
      for (const g of gaps) {
        if (goalCount(a.days, g) < GAP_GOALS[g]!.n) shortBefore[g] = (shortBefore[g] ?? 0) + 1;
        if (goalCount(b.days, g) < GAP_GOALS[g]!.n) short[g] = (short[g] ?? 0) + 1;
      }
    }
    const at = `${category} ${diet}`;
    check(`${at}: gap foods lose no plan`, lost === 0, `${lost} plans`);
    check(`${at}: gap foods take no quiz group away`, worse === 0, `${worse} plans`);
    check(`${at}: a covered week is left as it is`, changedCovered === 0, `${changedCovered} plans`);
    check(`${at}: source days carry no gap foods`, markedSource === 0, `${markedSource} plans`);
    check(`${at}: gap foods belong to their gap`, badMark === 0, `${badMark} plans`);
    // W1 covers oily fish, legumes and whole grains; nuts are short where a low-kcal day drops its nut snack. Heavy
    // vegetarians at the kcal floor have no room left on any day (about 6 % of vegetarian weight-loss plans).
    for (const g of gaps) {
      check(`${at}: ${g} at its goal in 94 %+ of plans`, (short[g] ?? 0) <= Math.floor(plans * 0.06), `${short[g]} of ${plans} short`);
    }
    gapSummary.push(`${at.padEnd(23)} under the goal before → after: ${gaps.map((g) => `${g} ${shortBefore[g] ?? 0} → ${short[g] ?? 0}`).join(', ')}`);
  }
}

// The other moves, on weeks that lack the group (as an agent's week might): fitPlan closes the gap with a swap.
const variant = (map: Record<string, string>) =>
  baseline.map((d) => ({ ...d, meals: d.meals.map((m) => ({ ...m, items: m.items.map((it) => ({ ...it, food_id: map[it.food_id] ?? it.food_id })) })) }));
const lacking: [FoodGroupKey, Record<string, string>][] = [
  ['legumes', { red_beans: 'rice_cooked' }],
  ['oily_fish', { salmon: 'hake', mackerel: 'cod', sea_bass: 'pangasius', smoked_salmon: 'cottage_cheese' }],
  ['whole_grains', { oats: 'rusk', rye_sourdough: 'rusk', rice_cake: 'rusk' }],
];
for (const [group, map] of lacking) {
  for (const diet of group === 'oily_fish' ? (['omnivore'] as const) : (['omnivore', 'vegetarian'] as const)) {
    let plans = 0;
    let lost = 0;
    let short = 0;
    for (const category of ['weight_loss', 'maintenance', 'lean_bulk'] as PlanCategory[]) {
      const rules = { disliked: new Set<string>(), goTo: new Set<string>(), diet, category };
      const days = diet === 'vegetarian' ? swapDislikesByRules({ book: fb, days: variant(map), ...rules }).days : variant(map);
      for (const p of people) {
        const input = { book: fb, days, targets: targetsFor(p, category), category, diet };
        const a = fitPlan(input);
        const b = fitPlan({ ...input, gaps: [group] });
        if (a.ok !== b.ok) lost++;
        if (!b.ok) continue;
        plans++;
        if (goalCount(b.days, group) < GAP_GOALS[group]!.n) short++;
      }
    }
    check(`${group} ${diet}, a week without it: no plan lost`, lost === 0, `${lost} plans`);
    check(`${group} ${diet}, a week without it: at its goal in 99 %+ of plans`, short <= Math.floor(plans * 0.01), `${short} of ${plans} short`);
    gapSummary.push(`${`${group} ${diet}`.padEnd(23)} from a week without it: ${short} of ${plans} plans under the goal`);
  }
}

// One plan in full: a weight-loss omnivore at 1,500 kcal loses W1's nut snack on day 2; skyr gets cashews instead of
// dark chocolate on day 5 (cashews: the nut the week has most of).
const one = buildRulesPlan({
  book: fb,
  days: baseline,
  targets: targetsFor({ sex: 'male', kg: 80, cm: 155, age: 25, activity: 1.2 }, 'weight_loss'),
  disliked: new Set(),
  goTo: new Set(),
  diet: 'omnivore',
  category: 'weight_loss',
  gaps: ['nuts'],
});
const d5snack = one.days[4].meals.find((m) => m.meal === 'snack');
check(
  'day 5 snack: dark chocolate → cashews',
  d5snack?.name.en === 'Skyr with raspberries and cashews' && !!d5snack.items.find((i) => i.food_id === 'cashews' && i.gap === 'nuts'),
  JSON.stringify(d5snack),
);
check('gap note', same(gapNotes(fb, one.days), ['Cashews on day 5, since you rarely eat nuts and seeds.']), JSON.stringify(gapNotes(fb, one.days)));
const goTo = buildRulesPlan({
  book: fb,
  days: baseline,
  targets: targetsFor({ sex: 'male', kg: 80, cm: 155, age: 25, activity: 1.2 }, 'weight_loss'),
  disliked: new Set(['cashews']),
  goTo: new Set(['walnuts']),
  diet: 'omnivore',
  category: 'weight_loss',
  gaps: ['nuts'],
});
const goToNuts = [...new Set(gapItems(goTo.days).map((i) => i.food_id))];
check('a go-to nut comes first, a disliked one never', same(goToNuts, ['walnuts']) && !JSON.stringify(goTo.days).includes('"cashews"'), JSON.stringify(goToNuts));

// gapNotes wording: one line per group, foods with their days, a repeated day counted.
const noted: PlanDay[] = [1, 2, 3].map((day) => ({
  day,
  meals: [
    {
      meal: 'breakfast' as const,
      name: { en: 'Oat bowl' },
      items: [item('oats', 40, 'carb'), ...(day !== 2 ? [{ ...item('almonds', 15, 'fat'), gap: 'nuts' as const }] : [])],
    },
    { meal: 'dinner' as const, name: { en: 'Dinner' }, items: [...(day === 2 ? [{ ...item('lentils_cooked', 150, 'carb'), gap: 'legumes' as const }] : [])] },
  ],
}));
noted.push({ ...noted[0], day: 4, repeat_of: 1 });
check(
  'gap notes: one line per group, days listed',
  same(gapNotes(fb, noted), ['Lentils on day 2, since you rarely eat beans, lentils or chickpeas.', 'Almonds on days 1, 3 and 4, since you rarely eat nuts and seeds.']),
  JSON.stringify(gapNotes(fb, noted)),
);

// 6. Dish names after a swap use the food's main word and the words that go with it.
const renamed = (name: string, from: string, to: string) => renameDish(name, fb.get(from)!, fb.get(to)!);
const names: [string, string, string, string][] = [
  ['Chicken chili with red beans', 'red_beans', 'lentils_cooked', 'Chicken chili with lentils'],
  ['Tortilla with chicken and beans', 'red_beans', 'chickpeas_cooked', 'Tortilla with chicken and chickpeas'],
  ['Chicken breast with onion and garlic, salad, rice', 'rice_cooked', 'quinoa_cooked', 'Chicken breast with onion and garlic, salad, quinoa'],
  ['Big chicken salad', 'chicken_breast', 'tofu_firm', 'Big firm tofu salad'],
  ['Oven salmon with beet salad', 'salmon', 'trout', 'Oven trout with beet salad'],
  ['Skyr with raspberries and dark chocolate', 'dark_chocolate_80', 'almonds', 'Skyr with raspberries and almonds'],
  ['Hake with lemon and broccoli', 'potato_boiled', 'lentils_cooked', 'Hake with lemon and broccoli'],
];
for (const [name, from, to, want] of names) {
  const got = renamed(name, from, to);
  check(`rename "${name}" (${from} → ${to})`, got === want, got);
}

console.log(summary.join('\n'));
console.log(gapSummary.join('\n'));
console.log(`\n${passed} checks passed${failed ? `, ${failed} failed` : ''}.`);
process.exit(failed ? 1 : 0);
