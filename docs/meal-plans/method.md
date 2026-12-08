# How to build a meal plan (method)

The method behind the reference plans in this folder. It was worked out with the owner on 2026-12-07
while building plan W1 (`examples/W1-weight-loss-1500.md`). Read `README.md` first for status and open
decisions; `categories.md` says how the four categories change the numbers.

## 1. Start from a calorie and macro target, never from a fixed plan

- In the app, the target comes from `src/lib/nutrition.ts` (`macroTargets`): Mifflin-St Jeor BMR ×
  activity = TDEE, then the goal's deficit or surplus, a kcal floor (1,200 women / 1,500 men), protein in
  g/kg and fat at 25 % of kcal. A plan is sized to that target; it doesn't bring its own.
- For a coaching client with no stats (W1's case), assume a typical person for the audience and say so in
  the plan. W1 assumed a young woman starting to exercise and landed at ~1,500 kcal/day.
- Daily protein should meet the target; a plan may go over it (W1 averages 132 g; a 60 kg woman's target
  at 1.8 g/kg would be ~110 g). Fat stays near 25 % of kcal (W1: 24–31 %). Carbs fill the rest.

## 2. Split the day the way the diary does

Breakfast / lunch / dinner / snack = 25 / 30 / 30 / 15 % of kcal, each with a ±15 % band
(`MEALS` and `BAND` in `src/lib/diary.ts`). A plan that matches these shares looks "on target" in the
diary when the user logs it. W1 is close: breakfast 22–30 %, lunch 29–38 %, dinner 23–33 %, snack
10–15 %. Its tortilla lunch with a banana (38 %) is the outlier.

## 3. Build every main meal on one plate formula

**Protein source + non-starchy vegetables + one measured carb + a small, controlled fat.**

Owner's template meals (the starting point for W1):

| Slot | Template |
|---|---|
| Breakfast | 3–4 eggs with avocado or mozzarella, red pepper and spinach, plus skyr |
| Breakfast | Oat bowl: equal parts skyr (or cottage cheese) and Greek yogurt, oats, fruit (blueberries, kiwi), cinnamon |
| Lunch / dinner | Chicken breast slow-fried in minimal butter with onion, garlic, spices; salad or boiled broccoli; rice or boiled potatoes |
| Lunch / dinner | Omega-3 fish (salmon, mackerel, trout, sea bass); salad / broccoli / beets; potatoes or rice |
| Lunch / dinner | Lean fish or seafood (hake, pangasius, sea bream, mussels, shrimp); salad / broccoli / beets; potatoes or rice |
| Lunch / dinner | Tortilla with vegetables, beans, chicken, skyr and cheese (+ banana for carbs) |
| Lunch / dinner | Pasta with tomato sauce, mushrooms, vegetables, chicken, basil and cheese |
| Snack | Crackers or rye bread with skyr, tomato and cheese |
| Snack | Rye bread with skyr, smoked salmon and dill |
| Snack | Raw almonds; others from the shopping list (rice cakes, rice chips, cashews, 80 % chocolate, protein bar) |

New meals are welcome if they keep the formula (W1 added shrimp with garlic, skyr parfait, chicken
stir-fry with cabbage, big chicken salad, chicken chili with red beans, eggs with smoked salmon, skyr with
raspberries and chocolate). Repeating meals across the week is fine; the owner said so.

## 4. Keep the week simple to shop and cook

- One rhythm the client can remember. W1: **lunch = chicken, dinner = fish, every day**, with oily fish
  three times a week. Chicken is cooked for 2–3 days at once (tips on day 1 and day 7 say so).
- Plan from the client's shopping list. Every ingredient in W1 is on it except two herbs (dill, basil);
  spices fall under the list's "favourite spices".
- Give each day one practical tip (prep, label check, a swap), not motivation.

## 5. Write portions so they can't be misread

| Food | Weight means |
|---|---|
| Meat, fish, seafood | **raw** weight |
| Rice, potatoes | **cooked** weight |
| Pasta, oats | **dry** weight |
| Eggs | count (1 egg ≈ 55 g edible) |
| Butter | teaspoons (1 tsp ≈ 5 g) |
| Vegetables | typical serving; **unlimited** in deficit plans |

Write the gram amount in every line of the plan. "A handful" is only for berries and leafy greens.

## 6. Owner's food rules (apply to every category unless `categories.md` says otherwise)

- **Avoid as hard as possible:** sugar and sugary drinks; sunflower, rapeseed and palm oil and processed
  seed oils; foods that contain them; white bread.
- **Salads (deficit plans):** no olive oil dressing (1 tbsp ≈ 120 kcal and easy to overpour). Salt with
  lemon or vinegar if the client can manage it; otherwise a skyr dressing (2 tbsp skyr, lemon, garlic,
  dill, salt).
- **Cooking fat:** a teaspoon of butter per cooked meal. Extra virgin olive oil is on the shopping list;
  the rule above only keeps it off salads in deficit plans.
- **Nuts raw rather than roasted. Chocolate only 80 % cocoa. Rye/sourdough bread, limited.**
- **Read labels** on pasta sauce, protein bars, rice chips, rusks and crackers: no added sugar, no sunflower
  or palm oil. Store-bought versions often have both.
- **Carbs follow training:** fruit and extra starch on training days; on rest days the dinner starch can be
  halved.

## 7. Compute, don't estimate

Every number in a plan (meal kcal, day totals, protein) comes from code:
`node docs/meal-plans/check-plan.mjs <plan.json> --kcal <target> --protein <target>`.
It reads `food-values.json`, prints each meal's kcal, macros and share of the day, flags meals outside the
diary band, days more than 7.5 % off the kcal target and fat outside 18–35 % of kcal. Round the published figures (≈ 1,400 kcal, 130 g).

Lesson from W1: its average is right on target (1,497 kcal) but days swing from 1,404 to 1,639. For a
coaching handout that's fine; for app-generated plans keep each day within ±7.5 % of the user's target (owner, 2026-12-09; was ±5 %).

## 8. Safety lines a plan never crosses

- Never below the kcal floor in `nutrition.ts` (1,200 women / 1,500 men), whatever the goal.
- Coaching: no plan, only a "talk to your doctor" message, for: under 18; pregnancy or breastfeeding; a
  current or past eating disorder; diabetes, kidney disease or other conditions managed with medication or
  a special diet. Allergies and intolerances exclude foods; they never get "small amounts".
- App (owner, 2026-12-08): a **disclaimer only**, no health questions. It names the same groups and tells
  them to ask a doctor before following the plan. The quiz asks no allergy or health questions.
- No medical claims (cures, detox, "burns fat"). Present portions as a starting point and say what to do if
  the client is constantly hungry or can't train (W1: add 50 g rice or potatoes at lunch).
- Totals in a handout are approximate and say so; they come from typical values, not the client's brands.

## 9. Deliverable for coaching clients (not the app)

W1 went to the client as a 9-page A4 design in **Bulgarian**: page 1 the week at a glance (table of all
28 meals plus the rhythm), one page per day (four meal cards with grams, kcal/protein for the day, a tip),
and a notes page (salads, portions, evening carbs, labels, swaps, calories and water). Look: blush pink
like her shopping list (`#FBEFF3` ground, plum `#7A2E52` headings), Cormorant Garamond headings, Manrope
body. Address the client informally ("ти") and with the right grammatical gender.

This look is for client handouts only. The app's UI stays on the dark red-and-gray tokens in
`src/lib/theme.ts`.
