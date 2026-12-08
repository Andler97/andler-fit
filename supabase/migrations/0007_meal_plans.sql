-- Meal plans (owner, 2026-12-08): an approved food list, baseline plans per category and diet, quiz answers,
-- and one active personalised plan per user. Baselines and the approved list are written only by migrations
-- (or the service role); user plans, quiz answers and the run log only by the meal-plan edge function.

-- ===== meal_plan_foods: the approved food list the agent swaps within =====
-- One row per foods row. `role` drives swaps (same role only) and scaling (see categories.md); min/max are
-- the grams a scaled item stays within; step is the kitchen unit grams round to (an egg, half a banana,
-- a teaspoon, 10 g of meat). Tags feed the food rules and the quiz's food groups.
create table public.meal_plan_foods (
  food_id uuid primary key references public.foods(id) on delete restrict,
  name_en text not null,
  name_bg text,
  role text not null check (role in ('protein', 'carb', 'fruit', 'fat', 'veg', 'treat')),
  vegetarian boolean not null,
  is_treat boolean not null default false,
  shopping_group text not null check (shopping_group in ('produce', 'protein', 'dairy', 'pantry', 'snacks')),
  min_g numeric not null check (min_g > 0),
  max_g numeric not null,
  step_g numeric not null check (step_g > 0),
  -- One piece (egg 55 g, kiwi 75 g, slice 40 g, tsp 5 g) and what it's called; null when sold by weight.
  unit_g numeric check (unit_g > 0),
  unit_en text,
  -- Shopping list counts pieces (eggs, fruit) instead of grams.
  shop_by_count boolean not null default false,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  check (max_g >= min_g),
  check (role <> 'treat' or is_treat),
  check (not shop_by_count or unit_g is not null)
);
alter table public.meal_plan_foods enable row level security;
create policy meal_plan_foods_select on public.meal_plan_foods for select using (true);

-- ===== meal_plan_baselines: the owner's reference weeks (W1, …) =====
-- days: [{ day, tip: {en, bg}, meals: [{ meal, ref, name: {en, bg}, display: {bg: [..]},
--          items: [{ food_id, grams, role, label: {en} }] }] }]
create table public.meal_plan_baselines (
  id text primary key,
  category text not null check (category in ('weight_loss', 'maintenance', 'lean_bulk', 'dirty_bulk')),
  diet text not null check (diet in ('omnivore', 'vegetarian')),
  reference_kcal integer not null check (reference_kcal between 1000 and 6000),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  version integer not null default 1,
  name jsonb not null default '{}'::jsonb,
  audience text,
  rules jsonb not null default '[]'::jsonb,
  days jsonb not null check (jsonb_typeof(days) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meal_plan_baselines_lookup on public.meal_plan_baselines(category, diet) where status = 'approved';
create trigger trg_meal_plan_baselines_updated before update on public.meal_plan_baselines
  for each row execute function public.set_updated_at();
alter table public.meal_plan_baselines enable row level security;
create policy meal_plan_baselines_select on public.meal_plan_baselines for select using (status = 'approved');

-- ===== meal_plan_quiz: one set of answers per user =====
-- Diet type, go-to and disliked foods (approved food ids) and how often they eat food groups.
-- Not health data: no allergies, intolerances or conditions (owner, 2026-12-08). Keep it that way.
create table public.meal_plan_quiz (
  user_id uuid primary key references auth.users(id) on delete cascade,
  diet text not null check (diet in ('omnivore', 'vegetarian')),
  go_to_foods uuid[] not null default '{}',
  disliked_foods uuid[] not null default '{}',
  food_groups jsonb not null default '{}'::jsonb check (jsonb_typeof(food_groups) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_meal_plan_quiz_updated before update on public.meal_plan_quiz
  for each row execute function public.set_updated_at();
alter table public.meal_plan_quiz enable row level security;
create policy meal_plan_quiz_select_own on public.meal_plan_quiz for select
  using ((select auth.uid()) = user_id);
create policy meal_plan_quiz_delete_own on public.meal_plan_quiz for delete
  using ((select auth.uid()) = user_id);

-- ===== user_meal_plans: the personalised week, one active per user =====
-- targets: the goal targets the plan was scaled to ({kcal, protein_g, carbs_g, fat_g, floor_kcal}).
-- plan: { days: [{ day, tip, meals: [{ meal, ref, name, items: [{ food_id, grams, role, name, label }] }] }] }
-- validation: { ok, errors: [..], warnings: [..], days: [{ kcal, protein, carbs, fat }] }
-- notes: what the agent changed and why (non-approved picks carry their reason).
create table public.user_meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  baseline_id text not null references public.meal_plan_baselines(id),
  category text not null check (category in ('weight_loss', 'maintenance', 'lean_bulk', 'dirty_bulk')),
  diet text not null check (diet in ('omnivore', 'vegetarian')),
  targets jsonb not null,
  plan jsonb not null,
  source text not null check (source in ('agent', 'fallback')),
  validation jsonb not null,
  notes jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index user_meal_plans_one_active on public.user_meal_plans(user_id) where is_active;
create index user_meal_plans_user_created on public.user_meal_plans(user_id, created_at desc);
create index user_meal_plans_baseline on public.user_meal_plans(baseline_id);
create trigger trg_user_meal_plans_updated before update on public.user_meal_plans
  for each row execute function public.set_updated_at();
alter table public.user_meal_plans enable row level security;
create policy user_meal_plans_select_own on public.user_meal_plans for select
  using ((select auth.uid()) = user_id);

-- ===== meal_plan_runs: one row per plan request, for the retake rate limit =====
create table public.meal_plan_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  outcome text not null default 'started' check (outcome in ('started', 'agent', 'fallback', 'error')),
  detail text,
  created_at timestamptz not null default now()
);
create index meal_plan_runs_user_created on public.meal_plan_runs(user_id, created_at desc);
alter table public.meal_plan_runs enable row level security;
create policy meal_plan_runs_select_own on public.meal_plan_runs for select
  using ((select auth.uid()) = user_id);
