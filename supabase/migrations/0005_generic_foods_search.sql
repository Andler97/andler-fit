-- Generic ("common") foods + live search over the cached foods.
--
-- is_generic marks a USDA row the food-search function picked as the plain version of a query
-- ("egg" -> "Egg", sizes as portions). Search lists generic rows first.
alter table public.foods add column if not exists is_generic boolean not null default false;

-- Clients may only keep private custom foods. search_foods lists every public row to every user, so a
-- client-made is_public / is_generic row would otherwise show up in everyone's search.
-- Also wraps auth.uid() in a sub-select so it's evaluated once per statement (auth_rls_initplan).
drop policy if exists foods_select on public.foods;
create policy foods_select on public.foods for select
  using (is_public or source = 'off' or (select auth.uid()) = created_by);

drop policy if exists foods_insert_own_custom on public.foods;
create policy foods_insert_own_custom on public.foods for insert
  with check ((select auth.uid()) = created_by and source = 'custom' and not is_public and not is_generic);

drop policy if exists foods_update_own on public.foods;
create policy foods_update_own on public.foods for update
  using ((select auth.uid()) = created_by)
  with check ((select auth.uid()) = created_by and source = 'custom' and not is_public and not is_generic);

drop policy if exists foods_delete_own on public.foods;
create policy foods_delete_own on public.foods for delete
  using ((select auth.uid()) = created_by);

-- As-you-type search: substring match on name (trigram index foods_name_trgm), a trailing "s" also tried
-- singular, generic rows first, then exact / prefix matches, then similarity. security invoker: RLS applies.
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
    and case when packaged then f.source = 'off' else f.source in ('usda', 'custom') end
    and (f.name ilike '%' || p.esc || '%'
         or (p.esc_singular is not null and f.name ilike '%' || p.esc_singular || '%'))
  order by f.is_generic desc,
           coalesce(lower(f.name) = p.term or lower(f.name) = p.singular, false) desc,
           coalesce(lower(f.name) like p.esc || '%' or lower(f.name) like p.esc_singular || '%', false) desc,
           extensions.similarity(f.name, p.term) desc,
           length(f.name)
  limit least(greatest(coalesce(lim, 20), 1), 50);
$$;
