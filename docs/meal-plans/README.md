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
| `food-map.json` | W1's food keys mapped to real `foods` rows (USDA SR Legacy, or hand-set generics USDA lacks) |
| `w1-plan.mjs` | W1 resolved to those rows (mixed veg split, overrides applied); shared by the two scripts below |
| `build-w1-seed.mjs` | Re-checks W1 with the real per-100 g values; `--write` writes migration `0009_seed_w1.sql` |
| `approved-foods.json` | The approved food list (owner, 2026-12-08): English name (no Bulgarian words), Bulgarian name, quiz name (`quizEn`) and whether the quiz lists it (`inQuiz`), role, gram bounds and step, piece size, shopping group, tags |
| `build-approved-seed.mjs` | Builds `0010_seed_meal_plan_foods.sql` from `approved-foods.json` (`--write`); skips `pending` foods |
| `scale-w1.mts` | Scales W1 to the calibration people with the app's own scaling and validation (`node docs/meal-plans/scale-w1.mts`, `--category`, `--person N --detail`) |

## In the app (built 2026-12-08)

| Where | What |
|---|---|
| `supabase/functions/_shared/meal-plan-core.ts` | Goal → category, meal shares, food rules, scaling, validation, rule swaps, dish renaming. Shared by the app and the function |
| `supabase/functions/meal-plan/` | Edge function: `generate` (quiz → Claude swaps → scale → validate → retry once → rules fallback) and `rescale`; `prompt.ts` holds the system prompt and the answer schema |
| `supabase/migrations/0007`–`0012` | Tables (approved foods, baselines, quiz, user plans, runs), RLS and FK indexes, the W1 seed, the approved-food seed; 0011 adds quiz names (`quiz_en`, `in_quiz`) and drops the Bulgarian words from English names, 0012 renames those dishes in saved plans |
| `src/lib/meal-plans.ts` | Loading, generate/rescale calls, amounts and notes, Log meal, shopping list, device ticks |
| `src/app/(tabs)/meal-plans.tsx` | The tab: pop-up, "coming soon" states, plan view, Log meal |
| `src/app/meal-quiz.tsx`, `src/app/shopping-list.tsx` | The quiz and the weekly shopping list (modals) |

W1 scales to about 2,100 kcal at most (Day 5 is the limit). Above that the tab says "Coming soon" until a
bigger weight-loss baseline exists.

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
   with its state (raw, cooked, dry) and role. A new approved food also needs an English name with no
   Bulgarian words, its Bulgarian name, and a general quiz name (no state notes, plural for countable foods).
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
- **2026-12-08** "Approve as drafted": the approved food list (`approved-foods.json`), the disclaimer wording,
  the quiz's food groups (oily fish for omnivores, vegetables, fruit, legumes, whole grains, dairy, nuts and
  seeds; each Rarely / Weekly / Often), and "coming soon" for targets the baseline can't reach.
- **2026-12-08** The quiz names foods in general terms: no "(cooked)" or other state notes, "Eggs", every fruit
  in the plural (other countable foods too, for one style: Tomatoes, Rice cakes). Protein bars stay in plans but
  not in the quiz. Plans and the shopping list keep the exact names, which say how grams are measured.
- **2026-12-08** English names carry no Bulgarian words (Kashkaval → Yellow cheese, Sirene → White brine
  cheese), in the app and in these files; the Bulgarian names stay in `nameBg` / the `bg` fields for later.
- Owner's food rules from W1 (avoid list, label checks): `method.md` §6.

## Open decisions

1. Dirty bulk: the named list of banned "artificial harmful ingredients"; the weekly rate (code default
   0.5 kg/week, +550 kcal).
2. Exact diary shares for the bulks (proposal: 25/25/25/25 for breakfast/lunch/dinner/snack; the code uses it
   until the owner confirms).
5. Foods still `pending` in `approved-foods.json` (turkey breast, lean beef 90/10, bulgur): seed them once a
   USDA lookup works.
6. Plans turn users away too easily (owner, 2026-12-08; to be tackled in its own session): a few disliked foods
   can make the plan fail validation, and any target without a baseline (other categories, weight loss above
   ~2,100 kcal, vegetarian) gets "Coming soon".
3. Whether to also block plans for users whose profile age is under 18 (no new data needed).
4. Lactose-free and allergen-free plans, and allergies in the quiz: later, after GDPR consent and
   export/delete exist.
