-- 0018: personal bests per exercise (board, Andler Checklist: "dynamic personalized training (tracks history…)").
--
-- For each exercise asked for, from every set the user has logged: the heaviest set (the most reps at the top
-- weight), the most reps in a set without weight, the longest hold, each with the day it was first reached; and how
-- many workouts had the exercise, and when the first was. The app puts a trophy on a set that beats these, and shows
-- them on the exercise's history. Nothing is stored: deleting a workout from history changes the bests with it.
--
-- security invoker: RLS applies, and the user filter keeps workout_sets_user_exercise (user_id, exercise_id) in use.

create or replace function public.exercise_bests(p_exercise_ids uuid[])
returns table (
  exercise_id uuid,
  weight_kg numeric,
  weight_reps smallint,
  weight_on date,
  max_reps smallint,
  reps_on date,
  max_seconds smallint,
  seconds_on date,
  sessions integer,
  first_on date
)
language sql
stable
security invoker
set search_path = ''
as $$
  with logged as (
    select ws.exercise_id, ws.session_id, ws.reps, ws.seconds, ws.weight_kg, s.performed_on
    from public.workout_sets ws
    join public.workout_sessions s on s.id = ws.session_id
    where ws.exercise_id = any (p_exercise_ids) and ws.user_id = (select auth.uid())
  ),
  heaviest as (
    select distinct on (x.exercise_id) x.exercise_id, x.weight_kg, x.reps, x.performed_on
    from logged x
    where x.weight_kg > 0 and x.reps > 0
    order by x.exercise_id, x.weight_kg desc, x.reps desc, x.performed_on
  ),
  most_reps as (
    select distinct on (x.exercise_id) x.exercise_id, x.reps, x.performed_on
    from logged x
    where x.reps > 0 and coalesce(x.weight_kg, 0) = 0
    order by x.exercise_id, x.reps desc, x.performed_on
  ),
  longest as (
    select distinct on (x.exercise_id) x.exercise_id, x.seconds, x.performed_on
    from logged x
    where x.seconds > 0
    order by x.exercise_id, x.seconds desc, x.performed_on
  ),
  totals as (
    select x.exercise_id, count(distinct x.session_id)::integer as sessions, min(x.performed_on) as first_on
    from logged x
    group by x.exercise_id
  )
  select t.exercise_id, h.weight_kg, h.reps, h.performed_on, r.reps, r.performed_on, l.seconds, l.performed_on,
         t.sessions, t.first_on
  from totals t
  left join heaviest h on h.exercise_id = t.exercise_id
  left join most_reps r on r.exercise_id = t.exercise_id
  left join longest l on l.exercise_id = t.exercise_id;
$$;

revoke execute on function public.exercise_bests(uuid[]) from public, anon;
grant execute on function public.exercise_bests(uuid[]) to authenticated;
