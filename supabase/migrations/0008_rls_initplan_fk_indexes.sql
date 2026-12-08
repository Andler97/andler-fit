-- Advisor clean-up (2026-12-08). Same rules as before, written so auth.uid() is evaluated once per statement
-- (auth_rls_initplan), plus covering indexes for three foreign keys (unindexed_foreign_keys).

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select using ((select auth.uid()) = id);
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles for insert with check ((select auth.uid()) = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists goals_all_own on public.goals;
create policy goals_all_own on public.goals for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists weight_logs_all_own on public.weight_logs;
create policy weight_logs_all_own on public.weight_logs for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists food_log_all_own on public.food_log_entries;
create policy food_log_all_own on public.food_log_entries for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists fasting_settings_all_own on public.fasting_settings;
create policy fasting_settings_all_own on public.fasting_settings for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists fasting_logs_all_own on public.fasting_logs;
create policy fasting_logs_all_own on public.fasting_logs for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists push_tokens_all_own on public.push_tokens;
create policy push_tokens_all_own on public.push_tokens for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists food_favorites_all_own on public.food_favorites;
create policy food_favorites_all_own on public.food_favorites for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create index if not exists food_favorites_food_idx on public.food_favorites(food_id);
create index if not exists food_log_entries_food_idx on public.food_log_entries(food_id);
create index if not exists foods_created_by_idx on public.foods(created_by);
