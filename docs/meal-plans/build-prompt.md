# Prompt for Claude Code: build the Meal plans section

Paste everything below the line into Claude Code, opened in `C:\Andler\Andler-fit`. Written 2026-12-08
from the owner's decisions in chat; run it at high effort.

---

You're continuing andler-fit. Build the **Meal plans** section end to end: goal-based categories, a quiz,
an agent that personalizes a baseline plan, a plan screen, one-tap logging to the diary and a weekly
shopping list. Ship it for **weight loss first**; the other three categories work in code and show
"coming soon" until their baseline plans exist.

## Read first

1. `CLAUDE.md` (stack, auth gotchas, "Adding a feature", AI constraints, food-search contract).
2. `docs/meal-plans/README.md`, then `method.md`, `categories.md` and
   `examples/W1-weight-loss-1500.md` + `.json`. Those files hold the owner's rules and numbers; this
   prompt doesn't repeat all of them.
3. The Miro board (Andler Checklist frame): the "7-day meal plan section" card links to "Dietary quiz",
   which links to "Store data about user's go-to foods and foods absent/disliked in their diet". The
   sticky beside it lists omnivore ✅, vegetarian ✅, lactose-free and allergen-free (not yet).

Before your first change, commit the docs that are already in the working tree (`docs/meal-plans/`,
the meal-plans section in `CLAUDE.md`) as `docs: meal-plan reference files`.

## Owner decisions (don't reopen these)

- **Categories** come from the active goal: `lose_weight` → weight loss, `recomp` → maintenance,
  `gain_muscle` → lean bulk or dirty bulk. Lean bulk is `rate_kg_per_week` 0.25 (+275 kcal/day); dirty bulk
  keeps today's 0.5 (+550) for now. The user picks lean or dirty in the goal form.
- **Flow:** the first visit to the Meal plans tab shows a pop-up, **"Take the quiz"**. The quiz asks diet
  type (omnivore / vegetarian), go-to foods, disliked or absent foods, and how often they eat food groups
  (nutrition gaps, e.g. little fish → low omega-3). Then the agent adapts the category's baseline plan.
- **Agent freedom:** swap foods for same-role foods from an **approved food list**. Only when no approved
  option can reach the macro targets may it use other `foods` rows, and it must say why.
- **Agent runs only on quiz (re)take.** Goal or weight changes rescale the existing plan in code.
- **No allergies, intolerances or health questions** in the quiz. Safety is a **disclaimer only**.
- **Diary meal shares depend on the category.** Weight loss and maintenance keep 25/30/30/15
  (breakfast/lunch/dinner/snack). Bulks get a bigger snack share; use 25/25/25/25 for both until the owner
  confirms other values, and keep them in one table.
- **Food rules** (every category unless stated): avoid sugar and sugary drinks, seed oils (sunflower,
  rapeseed, palm) and foods containing them, white bread, trans fats. Weight loss: no olive oil on salads;
  maintenance and bulks: measured olive oil on salads (1 tsp–1 tbsp). Dirty bulk: sweets and treats
  allowed up to ~20 % of daily kcal, still no seed oils or trans fats, treats included. Cooking fat:
  1 tsp butter per cooked meal. Full list: `method.md` §6.
- **Diets at launch:** omnivore and vegetarian. Baselines for maintenance, lean bulk, dirty bulk and the
  vegetarian versions are written by the owner with Claude in chat and added later as JSON in
  `docs/meal-plans/examples/`. Don't write them yourself. Until a category has a baseline for the
  user's diet, that user sees "coming soon" (at first: omnivore weight loss only).
- **App look:** the dark red-and-gray tokens in `src/lib/theme.ts` and the kit components. The pink
  handout design in `method.md` §9 is for coaching PDFs, not the app.

## Milestones

Commit after each one (conventional commits), run `npx tsc --noEmit`, and give the owner a short report.
Stop and ask where this prompt says so.

### 1. Rate and category in the goal flow
- Pass `rate_kg_per_week` through `goal-form.tsx` → `saveGoal` → `macroTargets` and store it on the
  goal. The form shows the lean / dirty choice only for `gain_muscle`; edit-goal prefills it.
- One function maps a goal to its category (`weight_loss | maintenance | lean_bulk | dirty_bulk`).
  Existing gain goals carry the DB default 0.5, so they map to dirty bulk; that matches their current
  +550 kcal target.
- Diary: `MEALS` shares come from the user's category (`src/lib/diary.ts`, `mealRange`).

### 2. Schema (new migrations, own-row RLS, advisors at zero)
Design the tables yourself; they must cover:
- **Baseline plans**: id (e.g. `W1`), category, diet, reference kcal, status, and days → meals → items
  (`food_id`, grams, role, label), with EN + BG names and tips. Public read like `foods`; written only by
  migrations or service role.
- **Approved food list**: `food_id`, role (protein, carb, fruit, fat, veg, treat), vegetarian flag,
  treat flag, shopping group (produce, protein, dairy, pantry, snacks), sensible gram bounds. Start from
  the foods in `docs/meal-plans/food-values.json` plus same-role alternatives (e.g. turkey, cod, trout,
  lentils, tofu, cottage cheese, sweet potato, bulgur). **Show the owner the list before seeding it.**
- **Quiz answers** per user: diet type, go-to foods, disliked foods, food-group frequencies. Not health
  data; keep it that way.
- **User plans**: one active per user; baseline id, category, the target snapshot it was scaled to, the
  plan (days → meals → items with `food_id` and grams), source (`agent` or `fallback`), validation
  summary, created at.

### 3. Seed W1
- `examples/W1-weight-loss-1500.json` is the source. Map each food key to a real `foods` row (USDA generic
  first, via `food-search`; else a hand-set generic like migration 0006). Keep the mapping in a file
  under `docs/meal-plans/`.
- `veg_mixed` isn't a real food: split it into the vegetables named in each item's label, same total
  grams.
- Re-check W1 with the real per-100 g values. Its days should stay near the documented 1,400–1,650 kcal
  and 115–155 g protein; report any day that moves more than 5 %.

### 4. Scaling and validation (`src/lib/meal-plans.ts`, no AI)
- Scale a plan to the user's `macroTargets` by role, in the order in `categories.md` ("Scaling a plan to
  one user"): veg fixed, protein to the protein target, carb and fruit to the remaining kcal, fat to its
  share; round to kitchen units; keep items within their bounds.
- Validation, used for every plan the app stores: each day within ±5 % of target kcal; protein ≥ 95 % of
  target; fat 20–35 % of kcal; never below the kcal floor; every `food_id` exists; food rules above for
  the category and diet (vegetarian: no meat or fish; treats only in dirty bulk, ≤ 20 % of kcal; olive oil
  rules). Meal shares outside the diary band are warnings, not failures.
- Add a script that scales W1 for the six calibration people in `categories.md` and prints the checks,
  like `check-plan.mjs` does. No new dependencies without asking.

### 5. Agent (Supabase Edge Function, e.g. `meal-plan`)
- Follow CLAUDE.md's AI rules: model `claude-opus-5-5` unless the owner picks another; API key as a
  function secret (**ask the owner to set it**; never `EXPO_PUBLIC_*`); JWT verification on; user from the
  JWT. Read the current Claude API docs before writing the call (structured output, effort, refusals).
- Input: the user's targets, category, diet, quiz answers, the category's baseline and the approved list.
  The function's own prompt file carries the owner's rules (it can't read `docs/` at runtime).
- Output: structured swaps per item (approved `food_id`s; any non-approved pick flagged with a reason)
  and, for nutrition gaps, foods added within the same roles (e.g. oily fish twice a week). Foods only, no
  supplement advice.
- Server side: check every `food_id`, recompute macros from `foods`, scale (milestone 4), validate. On
  failure retry once with the errors; then fall back to the scaled baseline with dislikes swapped by
  rules, no AI. Store the result. Rate-limit quiz retakes (e.g. 3 a day).

### 6. Meal plans tab (UI)
- Fourth tab, **Meal plans**, built from `kit.tsx` and theme tokens.
- No quiz answers yet → the "Take the quiz" pop-up; the quiz; the disclaimer; a "making your plan" state;
  the plan.
- Plan view: Day 1–7 mapped to Monday–Sunday of the current week, opening on today. Each day shows
  breakfast, lunch, snack and dinner cards (dish, items with grams, kcal and macros), the day's totals and
  tip. Category without a baseline → "coming soon". A "Retake quiz" action.
- Disclaimer (before the first plan and reachable from the plan screen): the plan is general guidance,
  not medical advice; anyone under 18, pregnant or breastfeeding, with a current or past eating disorder,
  or on a medical diet should ask a doctor before following it. Show the owner the wording first.
- UI strings in English (i18n isn't set up); plan content shows the EN names, BG is stored for later.

### 7. Log a meal, and the shopping list
- "Log meal" on a meal card writes one diary entry per item through the existing tracking path
  (`trackFood` with a grams portion, so `food_id`, meal type and snapshotted macros match a
  manual log), on that plan day's date (the diary allows sign-up day … today + 7).
- Shopping list for the week: items summed per food and grouped by shopping group, in buyable units
  (eggs and fruit by count, the rest in grams); checked-off state can stay on the device.

### 8. Verify and document
- `npx tsc --noEmit`; `npx expo export --platform ios` and `android`; security and performance advisors
  at zero; check the stored rows with `execute_sql`.
- The owner runs it on his iPhone in Expo Go: quiz → plan → log a meal → the diary day shows it in the
  right meal card.
- Update CLAUDE.md's implementation status and `docs/meal-plans/README.md`.

## Ask the owner first

- The approved food list, the disclaimer wording and the Anthropic API key secret.
- Any change to the diary shares for bulks, or to what the quiz asks.
- Anything about allergies, intolerances, lactose-free or allergen-free plans, supplements, new
  categories, paid APIs, or a visual direction of your own.

## Out of scope for this build

Allergies and intolerances (health data: needs GDPR consent and export/delete first); lactose-free and
allergen-free plans; supplement suggestions; writing baselines other than W1; coaching handouts.
