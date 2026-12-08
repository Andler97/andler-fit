# Meal plans — reference files

Reference material for the **Meal plans** section of andler-fit, written so any Claude session can build
meal plans the way the owner wants them. Started 2026-12-07 from a real coaching plan (W1).

**Board:** the Andler Checklist has a "7-day meal plan section" card linked to the **Dietary quiz** card,
which links to "Store data about user's go-to foods and foods absent/disliked in their diet". A sticky next
to it: omnivore ✅, vegetarian ✅, lactose-free and allergen-free plans not yet.

## Files

| File | What it's for |
|---|---|
| `build-prompt.md` | The prompt for Claude Code to build the section (decisions, milestones, checks) |
| `method.md` | How to build a plan: targets, meal split, plate formula, portions, owner's food rules, safety, client handouts |
| `categories.md` | Weight loss, maintenance, lean bulk, dirty bulk: numbers, food style, vegetarian rules, scaling |
| `examples/W1-weight-loss-1500.md` | The approved weight-loss baseline: brief, shopping list, 7 days with grams and totals, changes and why |
| `examples/W1-weight-loss-1500.json` | The same plan as data (EN + BG names, grams per item, tips): the shape every baseline has |
| `food-values.json` | Approximate per-100 g values and a scaling `role` per food, used by the checker |
| `check-plan.mjs` | Prints per-meal and per-day kcal and macros for a plan JSON, flags misses against a target |

## How the section works (owner, 2026-12-08)

1. The user's **category comes from their goal**: lose weight → weight loss, recomp → maintenance, gain
   muscle → lean bulk or dirty bulk, picked in the goal form as the weekly rate.
2. Opening the **Meal plans** tab the first time shows a pop-up: **"Take the quiz"**. The quiz asks for
   diet type (omnivore / vegetarian), go-to foods, disliked or absent foods, and how often they eat food
   groups (to find nutrition gaps, e.g. little fish → low omega-3).
3. An **agent** (Claude, in an edge function) adapts the category's **baseline plan** to the answers:
   it swaps foods for same-role foods from an approved list, and only goes beyond that list when no
   approved option can reach the macro targets. The server recomputes every number and validates the plan.
4. The plan is **scaled to the user's targets in code**. A goal or weight change rescales it without an AI
   call; retaking the quiz makes a new plan.
5. The user can log a planned meal to the diary in one tap and get the week's shopping list.

## How to make a new baseline plan (for a Claude session)

Baselines are written **with the owner, in chat** (owner, 2026-12-08), then seeded by Claude Code.

1. Read `method.md`, then the category's section in `categories.md`, then W1 as the worked example.
2. Pick the calorie level from the calibration table in `categories.md`.
3. Write the plan as JSON in the W1 shape. Any food not in `food-values.json` gets added there first,
   with its state (raw, cooked, dry) and role.
4. Run `node docs/meal-plans/check-plan.mjs <plan.json> --kcal <target> --protein <target>` and adjust
   portions until every day passes. Quote only numbers the checker printed.
5. Add a `.md` beside the JSON (brief, week table, days, what changed and why), like W1's.
6. Client handouts in Bulgarian go out as designs (`method.md` §9); the repo keeps the EN + BG data.

## Decisions (owner)

- **2026-12-07** W1 is the reference calorie-deficit plan for women and smaller men.
- **2026-12-07** Four categories: weight loss, maintenance, lean bulk, dirty bulk.
- **2026-12-07** Lean bulk = +250–300 kcal/day (`gain_muscle` at 0.25 kg/week).
- **2026-12-07** Dirty bulk allows sweets and fats (e.g. ice cream); no trans fats or artificial harmful
  ingredients; staying healthy is still a priority.
- **2026-12-07** Diets at launch: omnivore and vegetarian.
- **2026-12-08** Plans are user-specific: baseline plan + quiz + agent (see above). Agent swaps within the
  approved food list and may go beyond it only when the targets can't otherwise be met.
- **2026-12-08** The agent runs on quiz (re)take only; goal or weight changes rescale in code.
- **2026-12-08** Quiz covers diet type, likes and dislikes, and nutrition gaps. **No allergies or
  intolerances** in this build (health data).
- **2026-12-08** Safety: a **disclaimer only**, no health questions.
- **2026-12-08** The section is a new tab, **Meal plans**; category comes from the goal.
- **2026-12-08** Diary meal shares depend on the category (bulks get a bigger snack share).
- **2026-12-08** Food rules: no seed oils in dirty bulk either (treats included); treats ≤ ~20 % of daily
  kcal in dirty bulk; measured olive oil (1 tsp–1 tbsp) on salads in maintenance and bulks, none in weight
  loss.
- **2026-12-08** Build every category in code; ship weight loss first. The other categories say "coming
  soon" until their baseline is written (in chat) and seeded.
- Owner's food rules from W1 (avoid list, label checks): `method.md` §6.

## Open decisions

1. Dirty bulk: the named list of banned "artificial harmful ingredients"; the weekly rate (code default
   0.5 kg/week, +550 kcal).
2. Exact diary shares for the bulks (proposal: 25/25/25/25 for breakfast/lunch/dinner/snack).
3. Whether to also block plans for users whose profile age is under 18 (no new data needed).
4. Lactose-free and allergen-free plans, and allergies in the quiz: later, after GDPR consent and
   export/delete exist.
