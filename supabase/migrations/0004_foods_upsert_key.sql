-- food-search upserts with ON CONFLICT (source, external_id). Postgres can only use a partial unique index
-- as that arbiter when the statement repeats the index predicate, which PostgREST doesn't, so every cache
-- upsert failed with 42P10 and items came back with foodId = null. A plain unique index works and still
-- allows many custom foods with a NULL external_id (NULLs are distinct).
drop index if exists public.foods_source_external_uniq;
create unique index foods_source_external_uniq on public.foods(source, external_id);
