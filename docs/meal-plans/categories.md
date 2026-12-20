# The four categories

The meal prep and recommendations section has four categories (owner, 2026-12-07): **weight loss,
maintenance, lean bulk, dirty bulk**. Each one is a goal in `src/lib/nutrition.ts` plus a weekly rate,
then a food style. Lines marked **Proposal** are not decided; ask the owner before building on them.

## Numbers per category

| Category | `goal_type` | `rate_kg_per_week` | Daily kcal | Protein | Fat | Status |
|---|---|---|---|---|---|---|
| Weight loss | `lose_weight` | 0.5 (code default) | TDEE − 550, floor 1,200 women / 1,500 men | 1.8 g/kg | 25 % of kcal | in code |
| Maintenance | `recomp` | — | TDEE | 2.0 g/kg | 25 % | in code (recomp = maintenance, owner 2026-11-18) |
| Lean bulk | `gain_muscle` | **0.25** | TDEE + 275 | 2.2 g/kg | 25 % | decided 2026-12-07; **code still uses 0.5** |
| Dirty bulk | `gain_muscle` | 0.5 | TDEE + 550 | 2.2 g/kg | 25 % target; plans may run to 35 % | rate is a **Proposal** |

kcal delta = rate × 7,700 kcal/kg ÷ 7. Carbs fill what's left after protein and fat (`macroTargets`).

**Code gap:** `saveGoal` (`src/lib/goals.ts`) never passes a rate, so every gain goal gets 0.5 kg/week
(+550 kcal), i.e. today's "gain muscle" is the dirty-bulk surplus. Lean bulk needs the rate passed through
and stored in `goals.rate_kg_per_week` (the column exists, default 0.5).

## Calibration: what the app's math gives real people

Computed with the same formulas as `macroTargets` (kcal rounded to 10). Use these to pick the calorie
level a reference plan should be written at.

| Person | TDEE | Weight loss | Maintenance | Lean bulk | Dirty bulk |
|---|---:|---|---|---|---|
| Woman, 55 kg, 160 cm, 30 y, light | 1,700 | 1,200 (floor) · 99 g | 1,700 · 110 g | 1,980 · 121 g | 2,250 · 121 g |
| Woman, 60 kg, 165 cm, 28 y, moderate | 2,060 | **1,510** · 108 g | 2,060 · 120 g | 2,340 · 132 g | 2,610 · 132 g |
| Woman, 70 kg, 170 cm, 35 y, moderate | 2,210 | 1,660 · 126 g | 2,210 · 140 g | 2,490 · 154 g | 2,760 · 154 g |
| Man, 68 kg, 172 cm, 30 y, light | 2,210 | 1,660 · 122 g | 2,210 · 136 g | 2,490 · 150 g | 2,760 · 150 g |
| Man, 80 kg, 180 cm, 30 y, moderate | 2,760 | 2,210 · 144 g | 2,760 · 160 g | 3,030 · 176 g | 3,310 · 176 g |
| Man, 90 kg, 185 cm, 25 y, active | 3,340 | 2,790 · 162 g | 3,340 · 180 g | 3,620 · 198 g | 3,890 · 198 g |

W1 averages 1,497 kcal, which is exactly the app's weight-loss target for the 60 kg woman. Scaled
±10 % it covers most women and smaller men in a deficit (1,350–1,650 kcal), as the owner intended.

## Weight loss (reference: W1)

- **Goal:** lose about 0.5 kg a week while training, without feeling starved.
- **Structure:** 3 meals + 1 snack. Plate formula from `method.md` §3. Vegetables unlimited.
- **Food style:** lean protein at every meal, measured starch, fats from whole foods (eggs, avocado, oily
  fish, raw nuts). No olive oil on salads. Fruit and extra starch on training days; dinner starch halved on
  rest days. Sweet things: 80 % chocolate in small amounts, fruit.
- **Avoid list applies in full** (`method.md` §6).

## Maintenance

- **Goal:** hold weight while training (the app's `recomp`: maintenance kcal, high protein).
- **Structure:** 3 meals + 1–2 snacks; same plate formula with bigger starch portions.
- **Food style:** W1's meals scaled up ~35–45 % for the same person (e.g. 60 kg woman: 1,510 → 2,060 kcal),
  carbs first. Avoid list applies in full.
- **Olive oil:** a measured 1 tsp–1 tbsp of extra virgin olive oil on salads is allowed here and in both
  bulks; still none in weight loss (owner, 2026-12-08).

## Lean bulk

- **Goal:** gain muscle with as little fat as possible: +250–300 kcal/day, ≈ 0.25 kg/week (owner,
  2026-12-07).
- **Structure:** 3 meals + 2 snacks; protein spread across all 5 (≈ 0.4 g/kg per main meal). Carbs around
  training: the meal before and after carries most of the starch.
- **Food style:** same whole foods as W1, denser: oats, rice, potatoes and pasta portions up; whole-milk
  dairy; eggs; lean red meat once or twice a week; nuts and nut butter; measured olive oil on salads.
  Avoid list applies in full.

## Dirty bulk

- **Owner's definition (2026-12-07):** like a classic dirty bulk, with sweets and fats (e.g. ice cream)
  allowed, **but no trans fats and no artificial harmful ingredients, and staying healthy is still a
  priority.**
- **What that changes from the avoid list:** sugar and sweets are allowed. Still out: trans fats
  (anything with partially hydrogenated oils), artificial harmful ingredients, and **seed oils
  (sunflower, rapeseed, palm), treats included** (owner, 2026-12-08). Many ice creams and pastries
  contain palm oil or "vegetable fats", so treats must be checked too.
- **Treats ≤ ~20 % of daily kcal** (owner, 2026-12-08).
- **Structure (Proposal):** 3 meals + 2–3 snacks; liquid calories help (whole milk, shakes of milk, oats,
  banana and peanut butter); one treat a day (ice cream, dessert). Measured olive oil on salads.
- **Keeping it healthy (Proposal):** every main meal still follows the plate formula; protein target and
  ≥ 400 g of vegetables and fruit a day stay.
- **Open:** the named list of banned "artificial harmful ingredients" (needs to be a list the app can
  check).

## Vegetarian (decided for launch, with omnivore; 2026-12-07)

Vegetarian = eggs and dairy, no meat or fish. Each category needs its own vegetarian meals in the library,
not omnivore meals with the chicken taken out, because the protein sources behave differently:

| 30 g protein from | Amount | kcal | Carbs (g) | Fat (g) |
|---|---:|---:|---:|---:|
| Chicken breast (raw) | 130 g | 143 | 0 | 2 |
| Hake (raw) | 176 g | 141 | 0 | 2 |
| Salmon (raw) | 150 g | 312 | 0 | 20 |
| Lean beef mince (raw) | 150 g | 264 | 0 | 15 |
| Skyr | 273 g | 172 | 11 | 1 |
| Cottage cheese / izvara | 286 g | 231 | 14 | 7 |
| Eggs | 238 g (≈ 4) | 340 | 2 | 23 |
| Firm tofu | 173 g | 250 | 5 | 15 |
| Lentils (cooked) | 333 g | 387 | 67 | 1 |
| Chickpeas (cooked) | 337 g | 553 | 92 | 9 |
| Red beans (drained) | 429 g | 471 | 69 | 2 |

- In weight-loss and maintenance plans, the protein comes from **skyr, cottage cheese, eggs and tofu**;
  legumes count as the meal's **carb**, not its protein. A lentil-only lunch hits 30 g protein only at
  ~390 kcal and 67 g carbs.
- Bulks have room for legumes as protein too.

## Scaling a plan to one user

Each category has a baseline week written at a reference calorie level (like W1 at 1,500). After the
quiz, the agent swaps foods to fit the user's likes, dislikes and nutrition gaps (`README.md`, "How the
section works"); then code scales portions to the user's `macroTargets`. Every food carries a `role` in
`food-values.json` (in the app: on the approved-food list), which drives both the swaps (same role) and
the scaling:

1. **veg** keeps its amount (vegetables are never scaled down).
2. **protein** items scale until the day meets the protein target.
3. **carb** and **fruit** items scale to absorb the remaining kcal.
4. **fat** items scale to keep fat near its share (25 %; up to 35 % in a dirty bulk).
5. **treat** items only appear in dirty-bulk plans.
6. Round to kitchen units: meat and fish 10 g; cooked starch 10 g; dry pasta and oats 5 g; eggs, slices,
   tortillas and fruit whole (banana and avocado in halves); butter, oil and nut butter by teaspoon or
   tablespoon.
7. Keep items in sensible bounds (e.g. 2–5 eggs, 100–250 g raw chicken, 80–350 g cooked rice). If the
   target can't be reached inside them, add or drop a snack, or swap in a denser or lighter library meal. The
   app (owner, 2026-12-09) drops snacks on a day that is over, adds another day's snack as a second one on a day
   that is short, tries the next-best stand-ins for swapped foods, and repeats a day that fits in place of one
   that doesn't (when at least 4 of 7 fit; the one closest in food groups), then puts in foods for the groups the
   quiz marks "Rarely" where the week has too little (2026-12-20). See `README.md`, "Fitting a week".
8. Check every day the way `check-plan.mjs` does: within ±7.5 % of the kcal target, protein ≥ 95 % of
   target, fat 18–35 % of kcal (owner, 2026-12-09; was ±5 % and 20–35 %), each meal near the diary's share
   where possible.

**Diary shares per category (owner, 2026-12-08):** the diary's 25/30/30/15 split (one snack slot) stays
for weight loss and maintenance. The bulks, with 2–3 snacks, get a bigger snack share so a logged plan
doesn't show the snack slot over target. Proposed: 25/25/25/25 for both bulks (not confirmed).

## Baseline plans still to write

Written with the owner in chat (owner, 2026-12-08), each at the calorie level from the calibration table
and checked with `check-plan.mjs`, then seeded by Claude Code. Until they exist, maintenance and lean bulk use
W1 and vegetarian plans use the omnivore week with meat and fish swapped (owner, 2026-12-09);
`scale-w1.mts --category maintenance` shows the result. Suggested order:

1. **M1** maintenance, ~2,100 kcal (70 kg woman / 68 kg man)
2. **LB1** lean bulk, ~3,000 kcal (80 kg man)
3. **DB1** dirty bulk, ~3,300 kcal (80 kg man), once the open points above are answered
4. **W2** weight loss for men, ~2,200 kcal (optional: W1 scales to it)
5. Vegetarian twins of each (W1-V, M1-V, LB1-V, DB1-V)
