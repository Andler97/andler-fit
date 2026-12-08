-- Plans made before 0011 copied W1's old English dish names ("… and sirene"). Rename them the same way in saved
-- plans (days and the baseline copy in source_days); the Bulgarian names are untouched.

update public.user_meal_plans
set plan = replace(replace(replace(plan::text,
  '"Rice cakes with skyr, tomato and sirene"', '"Rice cakes with skyr, tomato and white brine cheese"'),
  '"Omelette with spinach, mushrooms and sirene"', '"Omelette with spinach, mushrooms and white brine cheese"'),
  '"Rusks with skyr, tomato and sirene"', '"Rusks with skyr, tomato and white brine cheese"')::jsonb
where plan::text like '%and sirene"%';
