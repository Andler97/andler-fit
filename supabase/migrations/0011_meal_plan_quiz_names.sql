-- Quiz names and English-only names (owner, 2026-12-08).
-- * The quiz shows foods in general terms: quiz_en has no state or variant notes ("White rice", not "White rice
--   (cooked)") and puts eggs, fruit and other countable foods in the plural. Plans and the shopping list keep
--   name_en, whose notes say how the grams are measured.
-- * in_quiz = false keeps a food out of the quiz's pickers but available to plans (protein bars).
-- * English names carry no Bulgarian words: Kashkaval -> Yellow cheese, Sirene -> White brine cheese, on the
--   approved list, on their foods rows (food search) and in W1's dish names. name_bg keeps the Bulgarian names.
-- Generated from docs/meal-plans/approved-foods.json. Rows are referenced by (source, external_id).

alter table public.meal_plan_foods
  add column quiz_en text,
  add column in_quiz boolean not null default true;

comment on column public.meal_plan_foods.quiz_en is 'General name the quiz shows (null: name_en).';
comment on column public.meal_plan_foods.in_quiz is 'false: plans may use the food but the quiz does not list it.';

update public.foods set name = 'Yellow cheese' where source = 'custom' and external_id = 'meal-plan:kashkaval';
update public.foods set name = 'White brine cheese' where source = 'custom' and external_id = 'meal-plan:sirene';

update public.meal_plan_foods m
set name_en = v.name_en, quiz_en = v.quiz_en, in_quiz = v.in_quiz
from (values
  ('usda', '171287', 'Egg', 'Eggs', true),
  ('custom', 'meal-plan:skyr', 'Skyr (plain)', 'Skyr', true),
  ('custom', 'meal-plan:strained_yogurt', 'Strained yogurt (2 %)', 'Strained yogurt', true),
  ('usda', '173417', 'Cottage cheese (1 %)', 'Cottage cheese', true),
  ('usda', '172475', 'Firm tofu', 'Tofu', true),
  ('usda', '171077', 'Chicken breast (skinless)', 'Chicken breast', true),
  ('custom', 'meal-plan:hake', 'Hake', 'Hake', true),
  ('usda', '171955', 'Cod', 'Cod', true),
  ('custom', 'meal-plan:pangasius', 'Pangasius', 'Pangasius', true),
  ('custom', 'meal-plan:sea_bream', 'Sea bream', 'Sea bream', true),
  ('usda', '175142', 'Sea bass', 'Sea bass', true),
  ('usda', '175167', 'Salmon', 'Salmon', true),
  ('usda', '175154', 'Trout', 'Trout', true),
  ('usda', '175119', 'Mackerel', 'Mackerel', true),
  ('usda', '173687', 'Smoked salmon', 'Smoked salmon', true),
  ('usda', '175179', 'Shrimp', 'Shrimp', true),
  ('usda', '174216', 'Mussels', 'Mussels', true),
  ('custom', 'meal-plan:protein_bar', 'Protein bar', 'Protein bars', false),
  ('usda', '173904', 'Oats', 'Oats', true),
  ('usda', '2708408', 'White rice (cooked)', 'White rice', true),
  ('off', '20720155', 'Basmati rice (cooked)', 'Basmati rice', true),
  ('usda', '168917', 'Quinoa (cooked)', 'Quinoa', true),
  ('usda', '170438', 'Potatoes (boiled)', 'Potatoes', true),
  ('usda', '168483', 'Sweet potato (baked)', 'Sweet potatoes', true),
  ('usda', '169736', 'Pasta', 'Pasta', true),
  ('usda', '174285', 'Red kidney beans (canned, drained)', 'Red kidney beans', true),
  ('usda', '172421', 'Lentils (cooked)', 'Lentils', true),
  ('usda', '173757', 'Chickpeas (cooked)', 'Chickpeas', true),
  ('usda', '175037', 'Tortilla', 'Tortillas', true),
  ('usda', '172684', 'Rye sourdough bread', 'Rye bread', true),
  ('usda', '170250', 'Rice cake', 'Rice cakes', true),
  ('custom', 'meal-plan:rusk', 'Rusk (plain)', 'Rusks', true),
  ('usda', '2705385', 'Whole milk', 'Milk', true),
  ('usda', '171711', 'Blueberries', 'Blueberries', true),
  ('usda', '167755', 'Raspberries', 'Raspberries', true),
  ('usda', '167762', 'Strawberries', 'Strawberries', true),
  ('usda', '168153', 'Kiwi', 'Kiwis', true),
  ('usda', '173944', 'Banana', 'Bananas', true),
  ('usda', '2709215', 'Apple', 'Apples', true),
  ('usda', '169118', 'Pear', 'Pears', true),
  ('usda', '169097', 'Orange', 'Oranges', true),
  ('usda', '171705', 'Avocado', 'Avocados', true),
  ('usda', '173430', 'Butter', 'Butter', true),
  ('usda', '2710186', 'Extra virgin olive oil', 'Olive oil', true),
  ('usda', '170845', 'Mozzarella', 'Mozzarella', true),
  ('custom', 'meal-plan:sirene', 'White brine cheese', 'White brine cheese', true),
  ('custom', 'meal-plan:kashkaval', 'Yellow cheese', 'Yellow cheese', true),
  ('usda', '171247', 'Parmesan (grated)', 'Parmesan', true),
  ('usda', '170567', 'Almonds', 'Almonds', true),
  ('usda', '170162', 'Cashews', 'Cashews', true),
  ('usda', '170187', 'Walnuts', 'Walnuts', true),
  ('usda', '172470', 'Peanut butter (100 % peanuts)', 'Peanut butter', true),
  ('usda', '170273', 'Dark chocolate (80 %)', 'Dark chocolate', true),
  ('usda', '167575', 'Ice cream (vanilla, no palm oil)', 'Ice cream', true),
  ('usda', '171192', 'Tomato sauce (passata)', 'Tomato sauce', true),
  ('usda', '170108', 'Red pepper', 'Red peppers', true),
  ('usda', '168462', 'Spinach', 'Spinach', true),
  ('usda', '169247', 'Lettuce', 'Lettuce', true),
  ('usda', '170457', 'Tomato', 'Tomatoes', true),
  ('usda', '168409', 'Cucumber', 'Cucumbers', true),
  ('usda', '170000', 'Onion', 'Onions', true),
  ('usda', '170379', 'Broccoli', 'Broccoli', true),
  ('usda', '169146', 'Beetroot (cooked)', 'Beetroot', true),
  ('usda', '169251', 'Mushrooms', 'Mushrooms', true),
  ('usda', '169975', 'Cabbage', 'Cabbage', true),
  ('usda', '170393', 'Carrot', 'Carrots', true),
  ('usda', '172232', 'Basil', 'Basil', true),
  ('usda', '169230', 'Garlic', 'Garlic', true)
) as v(source, external_id, name_en, quiz_en, in_quiz)
join public.foods f on f.source = v.source and f.external_id = v.external_id
where m.food_id = f.id;

update public.meal_plan_baselines
set days = replace(replace(replace(days::text, '"Rice cakes with skyr, tomato and sirene"', '"Rice cakes with skyr, tomato and white brine cheese"'), '"Omelette with spinach, mushrooms and sirene"', '"Omelette with spinach, mushrooms and white brine cheese"'), '"Rusks with skyr, tomato and sirene"', '"Rusks with skyr, tomato and white brine cheese"')::jsonb
where days::text like '%and sirene"%';
