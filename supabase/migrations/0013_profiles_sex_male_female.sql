-- Sex is Male or Female only (owner, 2026-12-18: no "Other"); the goal form offers just those two.
--
-- 0001 declared the check inline (sex in ('male','female','other')), which Postgres names profiles_sex_check.
-- NOT VALID: from now on inserts and updates need 'male', 'female' or null (a profile before onboarding), but a row
-- saved as 'other' earlier doesn't block this migration. Such a row stays readable, and any update to it has to set
-- sex as well; the app's only profile update (saveGoal in src/lib/goals.ts) always does.
alter table public.profiles drop constraint if exists profiles_sex_check;
alter table public.profiles
  add constraint profiles_sex_check check (sex in ('male', 'female')) not valid;

-- If no row holds 'other', validate the check so the database guarantees it for every row.
do $$
begin
  if not exists (select 1 from public.profiles where sex = 'other') then
    alter table public.profiles validate constraint profiles_sex_check;
  end if;
end
$$;
