-- Rice staples (owner, 2026-11-21): "White rice (cooked)" and "Basmati rice (cooked)" must exist as common
-- (generic) foods, listed first when searching rice.
--
-- White rice: USDA FNDDS 2708408 "Rice, white, cooked, no added fat" (129 kcal / 100 g; 1 cup cooked = 158 g).
-- Basmati: USDA's SR Legacy and FNDDS have no basmati at all, so this uses Open Food Facts product 20720155
--   (Lidl "Basmati rice (cooked)", label values per 100 g cooked: 125 kcal, P 2.8 / C 26.5 / F 0.7, no salt),
--   the plainest cooked basmati there. It shows with the Open Food Facts badge, not "Verified · USDA".
insert into public.foods (
  source, external_id, barcode, name, brand,
  energy_kcal_100g, protein_100g, carbs_100g, fat_100g, sugars_100g, fiber_100g, saturated_fat_100g, salt_100g,
  portions, is_public, is_generic
)
values
  ('usda', '2708408', null, 'White rice (cooked)', null,
   129, 2.7, 28.0, 0.3, 0.1, 0.4, 0.1, 0.6,
   '[{"label": "1 cup, cooked", "grams": 158}]'::jsonb, true, true),
  ('off', '20720155', '20720155', 'Basmati rice (cooked)', null,
   125, 2.8, 26.5, 0.7, 0.1, 0.6, 0.0, 0.0,
   '[]'::jsonb, true, true)
on conflict (source, external_id) do update set
  name = excluded.name,
  brand = excluded.brand,
  energy_kcal_100g = excluded.energy_kcal_100g,
  protein_100g = excluded.protein_100g,
  carbs_100g = excluded.carbs_100g,
  fat_100g = excluded.fat_100g,
  sugars_100g = excluded.sugars_100g,
  fiber_100g = excluded.fiber_100g,
  saturated_fat_100g = excluded.saturated_fat_100g,
  salt_100g = excluded.salt_100g,
  portions = excluded.portions,
  is_public = true,
  is_generic = true;

-- Raw white rice had been auto-picked as "White rice" (360 kcal / 100 g, dry weight: ~3x a cooked portion).
-- Make it an ordinary row again; food-search restores its USDA description the next time it's listed.
update public.foods set is_generic = false, name = 'Rice, white, raw'
where source = 'usda' and external_id = '168879' and is_generic;

-- Generic foods show in the default (non-packaged) search whatever their source, so the Open Food Facts basmati
-- is found like the USDA ones. Otherwise unchanged from 0005.
create or replace function public.search_foods(q text, packaged boolean default false, lim integer default 20)
returns setof public.foods
language sql
stable
security invoker
set search_path = ''
as $$
  with t as (
    select term,
           case when length(term) > 3 and right(term, 1) = 's' then left(term, -1) end as singular
    from (select lower(btrim(coalesce(q, ''))) as term) s
  ), p as (
    select term,
           singular,
           replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') as esc,
           replace(replace(replace(singular, '\', '\\'), '%', '\%'), '_', '\_') as esc_singular
    from t
  )
  select f.*
  from public.foods f, p
  where length(p.term) >= 2
    and case when packaged then f.source = 'off' else (f.source in ('usda', 'custom') or f.is_generic) end
    and (f.name ilike '%' || p.esc || '%'
         or (p.esc_singular is not null and f.name ilike '%' || p.esc_singular || '%'))
  order by f.is_generic desc,
           coalesce(lower(f.name) = p.term or lower(f.name) = p.singular, false) desc,
           coalesce(lower(f.name) like p.esc || '%' or lower(f.name) like p.esc_singular || '%', false) desc,
           extensions.similarity(f.name, p.term) desc,
           length(f.name)
  limit least(greatest(coalesce(lim, 20), 1), 50);
$$;
