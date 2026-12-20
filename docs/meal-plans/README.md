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
| `check-plan.mjs` | Prints per-meal and per-day kcal and macros for a plan JSON, flags misses against a target (the app's limits: ±7.5 % kcal, fat 18–35 %) |
| `food-map.json` | W1's food keys mapped to real `foods` rows (USDA SR Legacy, or hand-set generics USDA lacks) |
| `w1-plan.mjs` | W1 resolved to those rows (mixed veg split, overrides applied); shared by the two scripts below |
| `build-w1-seed.mjs` | Re-checks W1 with the real per-100 g values; `--write` writes migration `0009_seed_w1.sql` |
| `approved-foods.json` | The approved food list (owner, 2026-12-08): English name (no Bulgarian words), Bulgarian name, quiz name (`quizEn`) and whether the quiz lists it (`inQuiz`), role, gram bounds and step, piece size, shopping group, tags |
| `build-approved-seed.mjs` | Builds `0010_seed_meal_plan_foods.sql` from `approved-foods.json` (`--write`); skips `pending` foods |
| `scale-w1.mts` | Fits W1 to the calibration people the way the app does (`fitPlan`: scaling, second snacks, repeated days, validation; `node docs/meal-plans/scale-w1.mts`, `--category`, `--person N --detail`) |
| `check-week.mts` | Checks which day a repeated day copies, the plan view's "Foods you rarely eat" rows, the foods put in for those gaps and dish names after a swap, on W1 rules plans for 576 body types (`node docs/meal-plans/check-week.mts`) |

## In the app (built 2026-12-08)

| Where | What |
|---|---|
| `supabase/functions/_shared/meal-plan-core.ts` | Goal → category, meal shares, food rules, which baseline a plan starts from (`pickBaseline`), scaling, validation, rule swaps, fitting a week (`fitPlan`, `buildRulesPlan`), dish renaming. Shared by the app and the function |
| `supabase/functions/meal-plan/` | Edge function: `generate` (quiz → Claude swaps → fit → validate → retry once → rules plan) and `rescale`; `prompt.ts` holds the system prompt and the answer schema |
| `supabase/migrations/0007`–`0012` | Tables (approved foods, baselines, quiz, user plans, runs), RLS and FK indexes, the W1 seed, the approved-food seed; 0011 adds quiz names (`quiz_en`, `in_quiz`) and drops the Bulgarian words from English names, 0012 renames those dishes in saved plans |
| `src/lib/meal-plans.ts` | Loading, generate/rescale calls, amounts and notes, Log meal, shopping list, device ticks |
| `src/app/(tabs)/meal-plans.tsx` | The tab: pop-up, "coming soon" states, plan view, Log meal |
| `src/app/meal-quiz.tsx`, `src/app/shopping-list.tsx` | The quiz and the weekly shopping list (modals) |

### Fitting a week (owner, 2026-12-09)

A plan never fails over one hard day. Code fits the week in this order (`fitPlan`, `buildRulesPlan` in the core):

1. **Scale** each day (`scaleDay`): protein aims at 100–120 % of the target but may rise to 150 % when reaching the
   kcal needs it; fat aims at 22–30 % of kcal, inside the 18–35 % that validation allows.
2. **Next-best swaps**: without AI, each disliked food (or a vegetarian's meat and fish) tries its best stand-in,
   then the next two, per day, until the day fits.
3. **A second snack** from another day on a day that is still short of kcal (marked `added`).
4. **A repeated day** in place of one that still can't be fitted, when at least 4 of 7 days fit (`repeat_of`). It
   copies the passing day that keeps the most of the coach's week (2026-12-19): no day twice while another is free,
   then the fewest food-group meals lost (oily fish, legumes, nuts, whole grains, fruit, dairy; losing one of W1's
   two legume meals costs more than one of its three nut snacks), then the earliest days. Before, it took the
   passing days in order, which cut legumes to one meal in 71 of 556 weight-loss plans (30 vegetarian); now none.
5. **Gap foods** (2026-12-20), for each group the quiz answered "Rarely" that the fitted week (its repeats included)
   has less of than the agent's rule 4 asks (`GAP_GOALS`: oily fish and legumes in 2 meals, nuts in 3, whole grains
   on 4 days; vegetables, fruit and dairy stay as W1 has them). One move at a time (`closeGaps`), kept only if its
   day still passes, the week stays valid, the group's count rises and no quiz group loses a meal. Nuts go on a
   sweet meal (in place of its dark chocolate, else added: "Oat bowl with blueberries, kiwi and almonds"), then on
   a salad (added, else in place of its cheese, which rule 4 would rather keep); the nut is a go-to one, else the
   one the week has most of. Legumes and whole grains replace a refined cooked side (rice, potatoes) at lunch or
   dinner; oily fish replaces a lean fillet. Days that pass on their own are tried first where the group is
   missing. Each new food carries `gap`; the stored `source_days` don't, so a rescale closes the gaps again for its
   own targets. Rules plans and the agent's plan (after its fit) both get this step.

"What we changed" says which foods were replaced, which foods were put in for a gap ("Cashews on day 5, since you
rarely eat nuts and seeds.", `gapNotes`) and which days got a second snack or repeat another day.

**Foods you rarely eat** (2026-12-19). The quiz says "Whatever you eat rarely, your week will have more of." The
plan view lists each group answered "Rarely" (oily fish for omnivores only) with how often the shown week has it:
meals for oily fish, legumes and nuts, days for whole grains, fruit and dairy, the lightest day's grams for
vegetables, and the foods by their quiz names (`quizGaps`, `foodGroupWeek`, `gapRows` in the core). It's computed
from the plan as shown, so it stays right after a rescale and for agent plans. W1 as written: oily fish 5 meals,
legumes 2, nuts 3, whole grains 6 days, fruit 4 days, dairy and at least 400 g of vegetables every day. A day over
its kcal at every item's minimum drops its snack (`scaleDay`), and two of W1's nut meals are snacks, so before gap
foods (step 5) 446 of 3,415 plans had nuts in under 3 meals. With every gap asked, measured on the 576 body types:
W1 still covers oily fish, legumes and whole grains, and nuts are under 3 meals in 34 plans (32 of 556 vegetarian
weight-loss plans, 2 vegetarian maintenance ones), all heavy users near the kcal floor whose days have no room
left (skyr and cottage cheese already at 400 g); the row then says so. Weeks without legumes, oily fish or whole
grains, as an agent's week might be, reach the goal in all but 5 of about 8,400 plans.
Validation: every day within ±7.5 % of the kcal target, protein ≥ 95 %, fat 18–35 % of kcal.

**Coverage.** Weight loss, maintenance and lean bulk, omnivore and vegetarian, all start from W1 (`pickBaseline`:
the category's own baseline, else its stand-in; vegetarian uses the omnivore week with meat and fish swapped).
Dirty bulk says "Coming soon" until DB1 exists. Measured on 576 body types (sex, weight, height, age, activity):
weight loss 95 % get a plan (vegetarian 95 %), maintenance 100 %, lean bulk 99 %; with 1–8 disliked foods 100 % at
the owner's 2,005 kcal. Most misses are heavy users at the kcal floor, whose protein target (1.8 g/kg of current
weight) doesn't fit their kcal (e.g. 1,200 kcal with 150 g protein): they still see "Coming soon", with both numbers.

## How the section works (owner, 2026-12-08)

1. The user's **category comes from their goal**: lose weight → weight loss, recomp → maintenance, gain
   muscle → lean bulk or dirty bulk, picked in the goal form as the weekly rate.
2. Opening the **Meal plans** tab the first time shows a pop-up: **"Take the quiz"**. The quiz asks for
   diet type (omnivore / vegetarian), go-to foods, disliked or absent foods, and how often they eat food
   groups (to find nutrition gaps, e.g. little fish → low omega-3).
3. An **agent** (Claude, in an edge function) adapts the category's **baseline plan** to the answers:
   it swaps foods for same-role foods from an approved list, and only goes beyond that list when no
   approved option can reach the macro targets. The server recomputes every number and validates the plan.
   If the agent can't be reached or its plan doesn't pass, the rules plan (no AI) is used.
4. The plan is **fitted to the user's targets in code** (above). A goal or weight change refits it without an AI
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
- **2026-12-09** Plans turn fewer users away: rebalance the scaling (protein may go past 120 % to reach the kcal,
  fat aims inside its band), try next-best swaps, add a second snack on short days, repeat a passing day.
- **2026-12-09** Validation: each day within **±7.5 %** of the kcal target (was ±5 %), fat **18–35 %** of kcal (was
  20–35 %); `check-plan.mjs` uses the same limits.
- **2026-12-09** Until their own baselines exist, **maintenance and lean bulk use W1**, and **vegetarian** plans use
  the omnivore week with meat and fish swapped (all three categories). Dirty bulk stays "Coming soon". This replaces
  the 2026-12-08 "coming soon until their baseline is written" for those categories.
- **2026-12-09** Runs that end without a plan don't count toward the 3 plans a day.
- Owner's food rules from W1 (avoid list, label checks): `method.md` §6.

## Open decisions

1. Dirty bulk: the named list of banned "artificial harmful ingredients"; the weekly rate (code default
   0.5 kg/week, +550 kcal).
2. Exact diary shares for the bulks (proposal: 25/25/25/25 for breakfast/lunch/dinner/snack; the code uses it
   until the owner confirms).
5. Foods still `pending` in `approved-foods.json` (turkey breast, lean beef 90/10, bulgur): seed them once a
   USDA lookup works.
6. Heavy users at the kcal floor: protein is 1.8–2.2 g/kg of **current** weight (`src/lib/nutrition.ts`), which
   W1 can't fit into 1,200–1,500 kcal (e.g. 150 g protein at 1,200 kcal), so they see "Coming soon". Basing protein
   on goal or lean weight would change everyone's targets, so it's the owner's call. (Item 6 used to be "plans
   turn users away too easily", resolved 2026-12-09 above.)
3. Whether to also block plans for users whose profile age is under 18 (no new data needed).
4. Lactose-free and allergen-free plans, and allergies in the quiz: later, after GDPR consent and
   export/delete exist.
